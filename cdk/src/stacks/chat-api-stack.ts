import * as cdk from 'aws-cdk-lib';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as iam from 'aws-cdk-lib/aws-iam';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as wafv2 from 'aws-cdk-lib/aws-wafv2';
import path from 'node:path';
import { Construct } from 'constructs';
import { SUPPORTED_API_VERSIONS } from '@govuk-chat-v2/agentic-chat-api-spec';
import {
  getResourceNamePrefix,
  isEphemeralEnvironment,
  repositoryRoot,
} from '../constants/environment.ts';

export interface ChatApiStackProps extends cdk.StackProps {
  serviceName: string;
  teamName: string;
  agentRuntimeArn: string;
  repositoryUrl: string;
  environment: string;
}

// API Gateway gives up on a buffered integration after 29 seconds, so a
// buffered lambda has no use for longer.
const BUFFERED_LAMBDA_TIMEOUT = cdk.Duration.seconds(30);

// The most API Gateway will stream a response for, and the most a lambda can
// run for. A run holds its thread until it finishes, so a lambda that dies
// without releasing must not hold it longer than it could have run for.
const STREAMING_LAMBDA_TIMEOUT = cdk.Duration.minutes(15);

// Invokes call a model, so they're limited far more tightly than other
// requests. WAF rate rules limit each end user, identified by the
// end-user-id header. WAF can't identify the API client, so stage throttles
// limit the API as a whole instead: API Gateway applies them to each method
// separately, and every client shares them.
const RATE_LIMITS = {
  stageInvokesPerSecond: 15,
  stageInvokeBurst: 30,
  stageDefaultMethodRequestsPerSecond: 180,
  stageDefaultMethodBurst: 360,
  endUserInvokesPerWindow: 15,
  endUserOtherRequestsPerWindow: 180,
  endUserWindowSeconds: 60,
};

const TOO_MANY_REQUESTS_BODY = JSON.stringify({ error: 'Too many requests' });

interface CognitoAuth {
  authorizer: apigateway.CognitoUserPoolsAuthorizer;
  scope: string;
  userPool: cognito.UserPool;
  appClient: cognito.UserPoolClient;
  tokenEndpoint: string;
}

export class ChatApiStack extends cdk.Stack {
  public readonly gatewayUrl: string;
  public readonly tokenEndpoint: string;
  public readonly userPoolId: string;
  public readonly userPoolArn: string;
  public readonly appClientId: string;

  constructor(scope: Construct, id: string, props: ChatApiStackProps) {
    super(scope, id, props);

    cdk.Tags.of(this).add('ServiceName', props.serviceName);
    cdk.Tags.of(this).add('TeamName', props.teamName);
    cdk.Tags.of(this).add('RepositoryUrl', props.repositoryUrl);
    cdk.Tags.of(this).add('Environment', props.environment);

    const auth = this.cognitoAuth();
    const table = this.table();
    const apiGateway = this.apiGateway(props, auth, table);
    this.webAcl(apiGateway);

    this.gatewayUrl = this.crossStackOutput('GatewayUrl', apiGateway.url);
    this.tokenEndpoint = this.crossStackOutput(
      'TokenEndpoint',
      auth.tokenEndpoint,
    );
    this.userPoolId = this.crossStackOutput(
      'UserPoolId',
      auth.userPool.userPoolId,
    );
    this.userPoolArn = this.crossStackOutput(
      'UserPoolArn',
      auth.userPool.userPoolArn,
    );
    this.appClientId = this.crossStackOutput(
      'AppClientId',
      auth.appClient.userPoolClientId,
    );
  }

  // Outputs the value and returns a reference to that output, for other
  // stacks to use. CDK's own cross-stack references don't work for
  // WebFunction: aws-cdk-lib 2.278.0 copies its configuration into a custom
  // resource after rendering it, leaving a plain Ref to this stack that
  // CloudFormation rejects. An explicit Fn::GetStackOutput survives the copy.
  // The consuming stack must declare its dependency on this one, as CDK
  // can't see it.
  //
  // TODO: Remove this, and DemoUiStack's explicit dependency in bin/app.ts,
  // once aws-cdk-lib releases a fix for
  // https://github.com/aws/aws-cdk/issues/39815.
  crossStackOutput(id: string, value: string): string {
    const output = new cdk.CfnOutput(this, id, { value });

    return cdk.Fn.getStackOutput(
      this.stackName,
      this.resolve(output.logicalId),
      this.region,
    );
  }

  cognitoAuth(): CognitoAuth {
    const userPool = new cognito.UserPool(
      this,
      `${getResourceNamePrefix()}-chat-api-user-pool`,
      {
        userPoolName: `${getResourceNamePrefix()}-chat-api-user-pool`,
        selfSignUpEnabled: false,
        removalPolicy: isEphemeralEnvironment()
          ? cdk.RemovalPolicy.DESTROY
          : cdk.RemovalPolicy.RETAIN,
      },
    );

    const invokeScope = new cognito.ResourceServerScope({
      scopeName: 'invoke',
      scopeDescription: 'Invoke the Chat API',
    });

    const resourceServer = userPool.addResourceServer(
      `${getResourceNamePrefix()}-chat-api-resource-server`,
      {
        identifier: 'chat-api',
        scopes: [invokeScope],
      },
    );

    const appClient = userPool.addClient(
      `${getResourceNamePrefix()}-chat-api-app-client`,
      {
        userPoolClientName: `${getResourceNamePrefix()}-chat-api-app-client`,
        generateSecret: true,
        oAuth: {
          flows: { clientCredentials: true },
          scopes: [
            cognito.OAuthScope.resourceServer(resourceServer, invokeScope),
          ],
        },
        // Longer-lived tokens for ephermeral environments so refreshing
        // doesn't need to happen so often
        accessTokenValidity: cdk.Duration.hours(
          isEphemeralEnvironment() ? 24 : 1,
        ),
      },
    );

    const domain = userPool.addDomain(
      `${getResourceNamePrefix()}-chat-api-domain`,
      {
        cognitoDomain: {
          domainPrefix: getResourceNamePrefix(),
        },
      },
    );

    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(
      this,
      `${getResourceNamePrefix()}-chat-api-authorizer`,
      {
        authorizerName: `${getResourceNamePrefix()}-chat-api-authorizer`,
        cognitoUserPools: [userPool],
      },
    );

    const tokenEndpoint = `https://${domain.domainName}.auth.${this.region}.amazoncognito.com/oauth2/token`;

    return {
      authorizer,
      scope: `chat-api/${invokeScope.scopeName}`,
      userPool,
      appClient,
      tokenEndpoint,
    };
  }

  table(): dynamodb.Table {
    const tableName = `${getResourceNamePrefix()}-chat-api`;

    const table = new dynamodb.Table(this, tableName, {
      tableName,
      partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'sk', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: 'expiresAt',
      removalPolicy: isEphemeralEnvironment()
        ? cdk.RemovalPolicy.DESTROY
        : cdk.RemovalPolicy.RETAIN,
    });

    table.addGlobalSecondaryIndex({
      indexName: 'gsi1',
      partitionKey: { name: 'gsi1pk', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'gsi1sk', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    return table;
  }

  apiGateway(
    props: ChatApiStackProps,
    auth: CognitoAuth,
    table: dynamodb.Table,
  ): apigateway.RestApi {
    const api = new apigateway.RestApi(
      this,
      `${getResourceNamePrefix()}-chat-api-gateway`,
      {
        restApiName: `${getResourceNamePrefix()}-chat-api-gateway`,
        // Edge-optimised endpoints cut a stream that's idle for 30 seconds,
        // regional ones after 5 minutes.
        endpointTypes: [apigateway.EndpointType.REGIONAL],
        deployOptions: {
          stageName: props.environment,
          throttlingRateLimit: RATE_LIMITS.stageDefaultMethodRequestsPerSecond,
          throttlingBurstLimit: RATE_LIMITS.stageDefaultMethodBurst,
          methodOptions: Object.fromEntries(
            [
              '/v1/threads/invoke/POST',
              ...SUPPORTED_API_VERSIONS.map(
                ({ version }) =>
                  // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
                  `/agentic-chat/v${version}/conversations/{conversationId}/messages/POST`,
              ),
            ].map((method) => [
              method,
              {
                throttlingRateLimit: RATE_LIMITS.stageInvokesPerSecond,
                throttlingBurstLimit: RATE_LIMITS.stageInvokeBurst,
              },
            ]),
          ),
        },
        defaultMethodOptions: {
          authorizationType: apigateway.AuthorizationType.COGNITO,
          authorizer: auth.authorizer,
          authorizationScopes: [auth.scope],
        },
      },
    );

    // API Gateway's default 429 body is { "message": ... }
    api.addGatewayResponse('throttled', {
      type: apigateway.ResponseType.THROTTLED,
      templates: { 'application/json': TOO_MANY_REQUESTS_BODY },
    });

    const agentStreamFunction = this.lambdaHandler(
      'threads/invoke.ts',
      {
        AGENT_RUNTIME_ARN: props.agentRuntimeArn,
        CHAT_API_TABLE_NAME: table.tableName,
        RUN_LOCK_LEASE_SECONDS: STREAMING_LAMBDA_TIMEOUT.toSeconds().toString(),
      },
      STREAMING_LAMBDA_TIMEOUT,
    );

    table.grantReadWriteData(agentStreamFunction);
    this.grantAgentInvoke(agentStreamFunction, props.agentRuntimeArn);

    const agentStreamLambda = new apigateway.LambdaIntegration(
      agentStreamFunction,
      {
        responseTransferMode: apigateway.ResponseTransferMode.STREAM,
        timeout: STREAMING_LAMBDA_TIMEOUT,
      },
    );

    const turnsFunction = this.lambdaHandler('threads/turns.ts', {
      CHAT_API_TABLE_NAME: table.tableName,
    });

    table.grantReadData(turnsFunction);

    const turnsLambda = new apigateway.LambdaIntegration(turnsFunction);

    const turnFeedbackFunction = this.lambdaHandler(
      'threads/turn-feedback.ts',
      { CHAT_API_TABLE_NAME: table.tableName },
    );

    table.grantReadWriteData(turnFeedbackFunction);

    const turnFeedbackLambda = new apigateway.LambdaIntegration(
      turnFeedbackFunction,
    );

    const v1 = api.root.addResource('v1');
    const threads = v1.addResource('threads');

    // POST /v1/threads/invoke
    const invoke = threads.addResource('invoke');
    invoke.addMethod('POST', agentStreamLambda);

    // GET /v1/threads/{threadId}/turns
    const threadById = threads.addResource('{threadId}');
    const turns = threadById.addResource('turns');
    turns.addMethod('GET', turnsLambda);

    // POST /v1/threads/{threadId}/turns/{turnId}/feedback
    const turnFeedback = turns.addResource('{turnId}').addResource('feedback');
    turnFeedback.addMethod('POST', turnFeedbackLambda);

    const createConversationFunction = this.agenticChatLambdaHandler(
      'create-conversation',
      'conversations/create.ts',
      { CHAT_API_TABLE_NAME: table.tableName },
    );

    table.grantWriteData(createConversationFunction);

    const showConversationFunction = this.agenticChatLambdaHandler(
      'show-conversation',
      'conversations/show.ts',
      { CHAT_API_TABLE_NAME: table.tableName },
    );

    table.grantReadData(showConversationFunction);

    const createMessageFunction = this.agenticChatLambdaHandler(
      'create-message',
      'messages/create.ts',
      {
        AGENT_RUNTIME_ARN: props.agentRuntimeArn,
        CHAT_API_TABLE_NAME: table.tableName,
        INVOKE_LOCK_LEASE_SECONDS:
          STREAMING_LAMBDA_TIMEOUT.toSeconds().toString(),
      },
      STREAMING_LAMBDA_TIMEOUT,
    );

    table.grantReadWriteData(createMessageFunction);
    this.grantAgentInvoke(createMessageFunction, props.agentRuntimeArn);

    const listMessagesFunction = this.agenticChatLambdaHandler(
      'list-messages',
      'messages/list.ts',
      { CHAT_API_TABLE_NAME: table.tableName },
    );

    table.grantReadData(listMessagesFunction);

    const createFeedbackFunction = this.agenticChatLambdaHandler(
      'create-feedback',
      'feedback/create.ts',
      { CHAT_API_TABLE_NAME: table.tableName },
    );

    table.grantReadWriteData(createFeedbackFunction);

    const agenticChat = api.root.addResource('agentic-chat');
    const createConversationIntegration = new apigateway.LambdaIntegration(
      createConversationFunction,
    );
    const showConversationIntegration = new apigateway.LambdaIntegration(
      showConversationFunction,
    );
    const listMessagesIntegration = new apigateway.LambdaIntegration(
      listMessagesFunction,
    );
    const createFeedbackIntegration = new apigateway.LambdaIntegration(
      createFeedbackFunction,
    );
    const createMessageIntegration = new apigateway.LambdaIntegration(
      createMessageFunction,
      {
        responseTransferMode: apigateway.ResponseTransferMode.STREAM,
        timeout: STREAMING_LAMBDA_TIMEOUT,
      },
    );

    // A route for each supported version, so API Gateway rejects any other.
    for (const { version } of SUPPORTED_API_VERSIONS) {
      const conversations = agenticChat
        .addResource(`v${version}`)
        .addResource('conversations');

      // POST /agentic-chat/v{version}/conversations
      conversations.addMethod('POST', createConversationIntegration);

      // GET /agentic-chat/v{version}/conversations/{conversationId}
      const conversation = conversations.addResource('{conversationId}');
      conversation.addMethod('GET', showConversationIntegration);

      // GET and POST /agentic-chat/v{version}/conversations/{conversationId}/messages
      const messages = conversation.addResource('messages');
      messages.addMethod('GET', listMessagesIntegration);
      messages.addMethod('POST', createMessageIntegration);

      // POST /agentic-chat/v{version}/conversations/{conversationId}/messages/{messageId}/feedback
      messages
        .addResource('{messageId}')
        .addResource('feedback')
        .addMethod('POST', createFeedbackIntegration);
    }

    return api;
  }

  webAcl(api: apigateway.RestApi): wafv2.CfnWebACL {
    const name = `${getResourceNamePrefix()}-chat-api-web-acl`;
    const tooManyRequestsBodyKey = 'too-many-requests';

    // The stage name prefixes the path as WAF sees it
    const pathEndsWith = (
      searchString: string,
    ): wafv2.CfnWebACL.StatementProperty => ({
      byteMatchStatement: {
        fieldToMatch: { uriPath: {} },
        positionalConstraint: 'ENDS_WITH',
        searchString,
        textTransformations: [{ priority: 0, type: 'NONE' }],
      },
    });

    // Shared by both end-user rules so every request falls into exactly one.
    // Adding an agentic chat message is the only POST to a path ending in
    // /messages, whatever its version or conversation.
    const invokeRequest: wafv2.CfnWebACL.StatementProperty = {
      andStatement: {
        statements: [
          {
            byteMatchStatement: {
              fieldToMatch: { method: {} },
              positionalConstraint: 'EXACTLY',
              searchString: 'POST',
              textTransformations: [{ priority: 0, type: 'NONE' }],
            },
          },
          {
            orStatement: {
              statements: [
                pathEndsWith('/v1/threads/invoke'),
                pathEndsWith('/messages'),
              ],
            },
          },
        ],
      },
    };

    const endUserRateLimit = (
      ruleName: string,
      priority: number,
      limit: number,
      scopeDownStatement: wafv2.CfnWebACL.StatementProperty,
    ): wafv2.CfnWebACL.RuleProperty => ({
      name: ruleName,
      priority,
      statement: {
        rateBasedStatement: {
          aggregateKeyType: 'CUSTOM_KEYS',
          customKeys: [
            {
              // Count requests separately for each end-user based on the 'end-user-id' header
              // WAF requires a text transformation even if no transformation is needed
              header: {
                name: 'end-user-id',
                textTransformations: [{ priority: 0, type: 'NONE' }],
              },
            },
          ],
          limit,
          evaluationWindowSec: RATE_LIMITS.endUserWindowSeconds,
          scopeDownStatement,
        },
      },
      action: {
        block: {
          customResponse: {
            responseCode: 429,
            customResponseBodyKey: tooManyRequestsBodyKey,
          },
        },
      },
      visibilityConfig: {
        cloudWatchMetricsEnabled: true,
        sampledRequestsEnabled: true,
        metricName: `${name}-${ruleName}`,
      },
    });

    const webAcl = new wafv2.CfnWebACL(this, name, {
      name,
      scope: 'REGIONAL',
      defaultAction: { allow: {} },
      customResponseBodies: {
        [tooManyRequestsBodyKey]: {
          contentType: 'APPLICATION_JSON',
          content: TOO_MANY_REQUESTS_BODY,
        },
      },
      rules: [
        endUserRateLimit(
          'end-user-invoke-limit',
          0,
          RATE_LIMITS.endUserInvokesPerWindow,
          invokeRequest,
        ),
        endUserRateLimit(
          'end-user-other-requests-limit',
          1,
          RATE_LIMITS.endUserOtherRequestsPerWindow,
          { notStatement: { statement: invokeRequest } },
        ),
      ],
      visibilityConfig: {
        cloudWatchMetricsEnabled: true,
        sampledRequestsEnabled: true,
        metricName: name,
      },
    });

    new wafv2.CfnWebACLAssociation(this, `${name}-association`, {
      resourceArn: api.deploymentStage.stageArn,
      webAclArn: webAcl.attrArn,
    });

    return webAcl;
  }

  lambdaHandler(
    handlerPath: string,
    environment?: { [key: string]: string },
    timeout: cdk.Duration = BUFFERED_LAMBDA_TIMEOUT,
  ): NodejsFunction {
    return this.chatApiFunction(
      handlerPath.replaceAll(/[^a-zA-Z0-9-]/g, '-'),
      `handlers/${handlerPath}`,
      environment,
      timeout,
    );
  }

  // Named for the operation it serves, as names from the paths of its
  // handlers would be longer than the 64 characters a function name can be.
  agenticChatLambdaHandler(
    operationName: string,
    handlerPath: string,
    environment?: { [key: string]: string },
    timeout: cdk.Duration = BUFFERED_LAMBDA_TIMEOUT,
  ): NodejsFunction {
    return this.chatApiFunction(
      `agentic-${operationName}`,
      `agentic-chat/handlers/${handlerPath}`,
      environment,
      timeout,
    );
  }

  grantAgentInvoke(lambdaFunction: NodejsFunction, agentRuntimeArn: string) {
    lambdaFunction.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock-agentcore:InvokeAgentRuntime'],
        resources: [
          // AgentCore requires both the base runtime ARN and a wildcard for sub-paths
          // (e.g. /runtime-endpoint/DEFAULT).
          agentRuntimeArn,
          `${agentRuntimeArn}/*`,
        ],
      }),
    );
  }

  chatApiFunction(
    nameSuffix: string,
    entryPath: string,
    environment: { [key: string]: string } | undefined,
    timeout: cdk.Duration,
  ): NodejsFunction {
    const functionName = `${getResourceNamePrefix()}-chat-api-${nameSuffix}`;

    return new NodejsFunction(this, functionName, {
      functionName: functionName,
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      timeout,
      environment: {
        POWERTOOLS_SERVICE_NAME: 'chat-api',
        ...environment,
      },
      entry: path.resolve(
        repositoryRoot(),
        `services/chat-api/src/${entryPath}`,
      ),
      handler: 'handler',
    });
  }
}
