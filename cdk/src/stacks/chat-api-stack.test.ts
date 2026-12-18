import * as cdk from 'aws-cdk-lib';
import baseContext from '../../cdk.json' with { type: 'json' };
import { Tags, Template, Match } from 'aws-cdk-lib/assertions';
import { vi, describe, expect, it, afterEach } from 'vitest';
import { SUPPORTED_API_VERSIONS } from '@govuk-chat-v2/agentic-chat-api-spec';
import { ChatApiStack } from './chat-api-stack.ts';

const context = {
  ...baseContext,
  // prevent stacks from being bundled
  'aws:cdk:bundling-stacks': [],
};

describe('ChatApiStack', () => {
  const baseProps = {
    serviceName: 'chat-api',
    teamName: 'chat',
    repositoryUrl: 'https://example.com/repo',
    environment: 'testing',
    agentRuntimeArn:
      'arn:aws:bedrock-agentcore:eu-west-1:123456789012:runtime/test',
  };

  function stackTemplate() {
    const app = new cdk.App({ context });
    const stack = new ChatApiStack(app, 'TestStack', baseProps);
    return Template.fromStack(stack);
  }

  function stackTags() {
    const app = new cdk.App({ context });
    const stack = new ChatApiStack(app, 'TestStack', baseProps);
    return Tags.fromStack(stack);
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('Stack tags', () => {
    it('sets common tags', () => {
      stackTags().hasValues({
        ServiceName: baseProps.serviceName,
        TeamName: baseProps.teamName,
        RepositoryUrl: baseProps.repositoryUrl,
        Environment: baseProps.environment,
      });
    });
  });

  describe('API lambda functions', () => {
    it('creates the agent-stream lambda with its environment and a lock lease matching its timeout', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );

      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: Match.stringLikeRegexp('chat-api-threads-invoke-ts'),
        Timeout: 900,
        Environment: {
          Variables: Match.objectLike({
            AGENT_RUNTIME_ARN: baseProps.agentRuntimeArn,
            POWERTOOLS_SERVICE_NAME: 'chat-api',
            CHAT_API_TABLE_NAME: { Ref: tableId },
            RUN_LOCK_LEASE_SECONDS: '900',
          }),
        },
      });
    });

    it('streams the agent-stream integration for as long as its lambda can run', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::Method', {
        Integration: Match.objectLike({
          ResponseTransferMode: 'STREAM',
          TimeoutInMillis: 900_000,
        }),
      });
    });

    it('creates the agentic create-message lambda with its environment and a lock lease matching its timeout', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );

      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: Match.stringLikeRegexp(
          'chat-api-agentic-create-message$',
        ),
        Timeout: 900,
        Environment: {
          Variables: Match.objectLike({
            AGENT_RUNTIME_ARN: baseProps.agentRuntimeArn,
            CHAT_API_TABLE_NAME: { Ref: tableId },
            INVOKE_LOCK_LEASE_SECONDS: '900',
          }),
        },
      });
    });

    it('lets the agentic create-message lambda invoke the agent', () => {
      const template = stackTemplate();

      const functions = template.findResources('AWS::Lambda::Function', {
        Properties: {
          FunctionName: Match.stringLikeRegexp(
            'chat-api-agentic-create-message$',
          ),
        },
      });
      const roleId =
        Object.values(functions)[0].Properties.Role['Fn::GetAtt'][0];

      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Action: 'bedrock-agentcore:InvokeAgentRuntime',
              Resource: Match.arrayWith([baseProps.agentRuntimeArn]),
            }),
          ]),
        },
        Roles: Match.arrayWith([Match.objectLike({ Ref: roleId })]),
      });
    });

    it('creates the threads-turns-ts lambda', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );

      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: Match.stringLikeRegexp('chat-api-threads-turns-ts'),
        Environment: {
          Variables: Match.objectLike({
            POWERTOOLS_SERVICE_NAME: 'chat-api',
            CHAT_API_TABLE_NAME: { Ref: tableId },
          }),
        },
      });
    });

    it('grants the threads-turns-ts lambda dynamodb:Query on the table', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );
      const functions = template.findResources('AWS::Lambda::Function', {
        Properties: {
          FunctionName: Match.stringLikeRegexp('chat-api-threads-turns-ts'),
        },
      });
      const roleId =
        Object.values(functions)[0].Properties.Role['Fn::GetAtt'][0];

      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Action: Match.arrayWith(['dynamodb:Query']),
              Effect: 'Allow',
              Resource: Match.arrayWith([{ 'Fn::GetAtt': [tableId, 'Arn'] }]),
            }),
          ]),
        },
        Roles: Match.arrayWith([Match.objectLike({ Ref: roleId })]),
      });
    });

    it('creates the threads-turn-feedback-ts lambda', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );

      template.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: Match.stringLikeRegexp(
          'chat-api-threads-turn-feedback-ts',
        ),
        Environment: {
          Variables: Match.objectLike({
            POWERTOOLS_SERVICE_NAME: 'chat-api',
            CHAT_API_TABLE_NAME: { Ref: tableId },
          }),
        },
      });
    });

    it('grants the threads-turn-feedback-ts lambda read-write access to the table', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );
      const functions = template.findResources('AWS::Lambda::Function', {
        Properties: {
          FunctionName: Match.stringLikeRegexp(
            'chat-api-threads-turn-feedback-ts',
          ),
        },
      });
      const roleId =
        Object.values(functions)[0].Properties.Role['Fn::GetAtt'][0];

      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Action: Match.arrayWith([
                'dynamodb:ConditionCheckItem',
                'dynamodb:PutItem',
              ]),
              Effect: 'Allow',
              Resource: Match.arrayWith([{ 'Fn::GetAtt': [tableId, 'Arn'] }]),
            }),
          ]),
        },
        Roles: Match.arrayWith([Match.objectLike({ Ref: roleId })]),
      });
    });

    it('grants the agent-stream lambda access to the table', () => {
      const template = stackTemplate();

      const [tableId] = Object.keys(
        template.findResources('AWS::DynamoDB::Table'),
      );
      const functions = template.findResources('AWS::Lambda::Function', {
        Properties: {
          FunctionName: Match.stringLikeRegexp('chat-api-threads-invoke-ts'),
        },
      });
      const roleId =
        Object.values(functions)[0].Properties.Role['Fn::GetAtt'][0];

      template.hasResourceProperties('AWS::IAM::Policy', {
        PolicyDocument: {
          Statement: Match.arrayWith([
            Match.objectLike({
              Resource: Match.arrayWith([{ 'Fn::GetAtt': [tableId, 'Arn'] }]),
            }),
          ]),
        },
        Roles: Match.arrayWith([Match.objectLike({ Ref: roleId })]),
      });
    });
  });

  describe('DynamoDB table', () => {
    it('creates the table with the keys, index and TTL attribute the repository expects', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::DynamoDB::Table', {
        TableName: Match.stringLikeRegexp('chat-api'),
        KeySchema: [
          { AttributeName: 'pk', KeyType: 'HASH' },
          { AttributeName: 'sk', KeyType: 'RANGE' },
        ],
        TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
        GlobalSecondaryIndexes: [
          Match.objectLike({
            IndexName: 'gsi1',
            Projection: { ProjectionType: 'ALL' },
          }),
        ],
      });
    });

    it('retains the table for non-ephemeral environments', () => {
      vi.stubEnv('ENVIRONMENT', 'prod');

      const productionTemplate = stackTemplate();

      productionTemplate.hasResource('AWS::DynamoDB::Table', {
        DeletionPolicy: 'Retain',
      });

      vi.unstubAllEnvs();
      const template = stackTemplate();

      template.hasResource('AWS::DynamoDB::Table', {
        DeletionPolicy: 'Delete',
      });
    });
  });

  describe('API Gateway', () => {
    it('serves the API from a regional endpoint', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::RestApi', {
        EndpointConfiguration: { Types: ['REGIONAL'] },
      });
    });

    it('creates a REST API', () => {
      const template = stackTemplate();

      template.resourceCountIs('AWS::ApiGateway::RestApi', 1);
    });

    it('exposes a /v1/threads/invoke resource path', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::Resource', {
        PathPart: 'v1',
      });
      template.hasResourceProperties('AWS::ApiGateway::Resource', {
        PathPart: 'threads',
      });
      template.hasResourceProperties('AWS::ApiGateway::Resource', {
        PathPart: 'invoke',
      });
    });

    it('exposes a GET /v1/threads/{threadId}/turns method', () => {
      const template = stackTemplate();

      const [turnsResourceId] = Object.keys(
        template.findResources('AWS::ApiGateway::Resource', {
          Properties: { PathPart: 'turns' },
        }),
      );

      template.hasResourceProperties('AWS::ApiGateway::Method', {
        HttpMethod: 'GET',
        ResourceId: { Ref: turnsResourceId },
      });
    });

    it('requires Cognito auth on POST /v1/threads/{threadId}/turns/{turnId}/feedback', () => {
      const template = stackTemplate();

      const [turnIdResourceId] = Object.keys(
        template.findResources('AWS::ApiGateway::Resource', {
          Properties: { PathPart: '{turnId}' },
        }),
      );
      const [feedbackResourceId] = Object.keys(
        template.findResources('AWS::ApiGateway::Resource', {
          Properties: {
            PathPart: 'feedback',
            ParentId: { Ref: turnIdResourceId },
          },
        }),
      );

      template.hasResourceProperties('AWS::ApiGateway::Method', {
        HttpMethod: 'POST',
        ResourceId: { Ref: feedbackResourceId },
        AuthorizationType: 'COGNITO_USER_POOLS',
        AuthorizationScopes: ['chat-api/invoke'],
      });
    });

    // Each agentic chat route, by its path below the version, and the name
    // of the operation its lambda is named for.
    const agenticChatRoutes = [
      {
        method: 'POST',
        path: 'conversations',
        operation: 'create-conversation',
      },
      {
        method: 'GET',
        path: 'conversations/{conversationId}',
        operation: 'show-conversation',
      },
      {
        method: 'GET',
        path: 'conversations/{conversationId}/messages',
        operation: 'list-messages',
      },
      {
        method: 'POST',
        path: 'conversations/{conversationId}/messages',
        operation: 'create-message',
        isStreamed: true,
      },
      {
        method: 'POST',
        path: 'conversations/{conversationId}/messages/{messageId}/feedback',
        operation: 'create-feedback',
      },
    ];

    it.each(
      SUPPORTED_API_VERSIONS.flatMap(({ version }) =>
        agenticChatRoutes.map((route) => ({ version, ...route })),
      ),
    )(
      'exposes $method /agentic-chat/v$version/$path from its lambda',
      ({ version, method, path, operation, isStreamed }) => {
        const template = stackTemplate();

        let resourceId: string | undefined;
        for (const pathPart of [
          'agentic-chat',
          `v${version}`,
          ...path.split('/'),
        ]) {
          [resourceId] = Object.keys(
            template.findResources('AWS::ApiGateway::Resource', {
              Properties: {
                PathPart: pathPart,
                ...(resourceId && { ParentId: { Ref: resourceId } }),
              },
            }),
          );
        }
        const [functionId] = Object.keys(
          template.findResources('AWS::Lambda::Function', {
            Properties: {
              FunctionName: Match.stringLikeRegexp(
                `chat-api-agentic-${operation}$`,
              ),
            },
          }),
        );

        template.hasResourceProperties('AWS::ApiGateway::Method', {
          HttpMethod: method,
          ResourceId: { Ref: resourceId },
          Integration: Match.objectLike({
            Uri: Match.objectLike({
              'Fn::Join': Match.arrayWith([
                Match.arrayWith([{ 'Fn::GetAtt': [functionId, 'Arn'] }]),
              ]),
            }),
            ...(isStreamed && {
              ResponseTransferMode: 'STREAM',
              TimeoutInMillis: 900_000,
            }),
          }),
        });
      },
    );

    it('requires Cognito auth on POST requests', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::Method', {
        HttpMethod: 'POST',
        AuthorizationType: 'COGNITO_USER_POOLS',
        AuthorizationScopes: ['chat-api/invoke'],
      });
    });

    it('requires Cognito auth on GET requests', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::Method', {
        HttpMethod: 'GET',
        AuthorizationType: 'COGNITO_USER_POOLS',
        AuthorizationScopes: ['chat-api/invoke'],
      });
    });

    it('outputs the gateway URL', () => {
      const template = stackTemplate();

      template.hasOutput('GatewayUrl', {});
    });

    it('throttles invokes separately from other requests and answers with the API error body', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::ApiGateway::Stage', {
        MethodSettings: Match.arrayWith([
          Match.objectLike({
            HttpMethod: '*',
            ResourcePath: '/*',
            ThrottlingRateLimit: 180,
            ThrottlingBurstLimit: 360,
          }),
          Match.objectLike({
            HttpMethod: 'POST',
            ResourcePath: '/~1v1~1threads~1invoke',
            ThrottlingRateLimit: 15,
            ThrottlingBurstLimit: 30,
          }),
          ...SUPPORTED_API_VERSIONS.map(({ version }) =>
            Match.objectLike({
              HttpMethod: 'POST',
              // eslint-disable-next-line unicorn/no-incorrect-template-string-interpolation -- API Gateway names a route's path parameters in braces
              ResourcePath: `/~1agentic-chat~1v${version}~1conversations~1{conversationId}~1messages`,
              ThrottlingRateLimit: 15,
              ThrottlingBurstLimit: 30,
            }),
          ),
        ]),
      });
      template.hasResourceProperties('AWS::ApiGateway::GatewayResponse', {
        ResponseType: 'THROTTLED',
        ResponseTemplates: {
          'application/json': Match.stringLikeRegexp('"error"'),
        },
      });
    });
  });

  describe('WAF', () => {
    it('rate limits each end user separately on invoke and other requests', () => {
      const template = stackTemplate();
      const endUserRateLimit = (
        limit: number,
        scopeDownStatement: object,
      ): object =>
        Match.objectLike({
          Statement: {
            RateBasedStatement: Match.objectLike({
              CustomKeys: [
                { Header: Match.objectLike({ Name: 'end-user-id' }) },
              ],
              Limit: limit,
              ScopeDownStatement: scopeDownStatement,
            }),
          },
          Action: {
            Block: {
              CustomResponse: Match.objectLike({ ResponseCode: 429 }),
            },
          },
        });
      const invokeRequest = {
        AndStatement: {
          Statements: [
            Match.objectLike({
              ByteMatchStatement: Match.objectLike({ SearchString: 'POST' }),
            }),
            {
              OrStatement: {
                Statements: ['/v1/threads/invoke', '/messages'].map(
                  (searchString) => ({
                    ByteMatchStatement: Match.objectLike({
                      PositionalConstraint: 'ENDS_WITH',
                      SearchString: searchString,
                    }),
                  }),
                ),
              },
            },
          ],
        },
      };

      template.hasResourceProperties('AWS::WAFv2::WebACL', {
        Rules: [
          endUserRateLimit(15, invokeRequest),
          endUserRateLimit(180, { NotStatement: { Statement: invokeRequest } }),
        ],
      });
    });

    it('associates the web ACL with the API stage', () => {
      const template = stackTemplate();

      const [stageId] = Object.keys(
        template.findResources('AWS::ApiGateway::Stage'),
      );

      template.hasResourceProperties('AWS::WAFv2::WebACLAssociation', {
        ResourceArn: Match.objectLike({
          'Fn::Join': Match.arrayWith([
            Match.arrayWith([Match.objectLike({ Ref: stageId })]),
          ]),
        }),
      });
    });
  });

  describe('Cognito', () => {
    it('creates a User Pool', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::Cognito::UserPool', {
        UserPoolName: Match.stringLikeRegexp('chat-api-user-pool'),
      });
    });

    it('creates a Resource Server with an invoke scope', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::Cognito::UserPoolResourceServer', {
        Identifier: 'chat-api',
        Scopes: Match.arrayWith([Match.objectLike({ ScopeName: 'invoke' })]),
      });
    });

    it('creates an App Client with client credentials flow', () => {
      const template = stackTemplate();

      template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
        AllowedOAuthFlows: ['client_credentials'],
        GenerateSecret: true,
      });
    });

    it('outputs the User Pool ID and App Client ID', () => {
      const template = stackTemplate();

      template.hasOutput('UserPoolId', {});
      template.hasOutput('AppClientId', {});
      template.hasOutput('TokenEndpoint', {});
    });
  });

  // Regression test: WebFunction leaves CDK's own cross-stack references as
  // plain Refs, which CloudFormation rejects, so the values other stacks
  // read must be explicit Fn::GetStackOutput references.
  describe('crossStackOutput', () => {
    it('outputs the value and returns a reference to that output', () => {
      const app = new cdk.App({ context });
      const stack = new ChatApiStack(app, 'TestStack', {
        ...baseProps,
        env: { region: 'eu-west-1' },
      });

      const reference = stack.crossStackOutput('Example', 'example-value');

      Template.fromStack(stack).hasOutput('Example', {
        Value: 'example-value',
      });
      expect(stack.resolve(reference)).toEqual({
        'Fn::GetStackOutput': {
          StackName: 'TestStack',
          OutputName: 'Example',
          Region: 'eu-west-1',
        },
      });
    });
  });
});
