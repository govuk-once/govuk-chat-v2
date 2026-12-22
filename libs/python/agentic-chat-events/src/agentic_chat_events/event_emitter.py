from enum import Enum, auto
from typing import Literal, TypedDict
from uuid import UUID, uuid4

from pydantic import MISSING, AnyUrl, BaseModel

from agentic_chat_events.events import v1
from agentic_chat_events.events.metadata import ApiVersion, models_for

# Written out rather than taken from the generated models, as their Literals
# have no names to import, and would each belong to one API version if they
# had. A test checks these match every version's.
type TextContentFormat = Literal["markdown", "plain"]

type ComponentBlockType = Literal[
    "guardrailNotice", "outOfScopeNotice", "sourcesSummary"
]

type GuardrailTriggeredSource = Literal["userMessage", "assistantMessage"]


class SourcesSummarySource(TypedDict):
    url: str
    title: str


class InvocationState(Enum):
    NOT_STARTED = auto()
    STARTED = auto()
    ENDED = auto()


class EventEmitter:
    """Creates one invocation's events, filling in what repeats between them,
    such as the invocation's id and each block's id."""

    def __init__(self, api_version: ApiVersion, invoke_id: str) -> None:
        self.models = models_for(api_version)
        self.invoke_id = invoke_id
        self.component_blocks = ComponentBlocks(api_version)
        self.update_events = UpdateEvents(api_version)
        self.invocation_state = InvocationState.NOT_STARTED
        self.text_block_id: UUID | None = None
        self.component_blocks_in_progress: dict[UUID, ComponentBlockType] = {}

    @property
    def text_block_in_progress(self) -> bool:
        return self.text_block_id is not None

    def invoke_started(self) -> v1.InvokeStartedEvent:
        if self.invocation_state is not InvocationState.NOT_STARTED:
            raise RuntimeError("The invocation has already started")
        self.invocation_state = InvocationState.STARTED
        return self.models.InvokeStartedEvent(invoke_id=self.invoke_id)

    def invoke_succeeded(self) -> v1.InvokeSucceededEvent:
        self._check_invocation_started()
        if self.text_block_in_progress or self.component_blocks_in_progress:
            raise RuntimeError("Blocks are still in progress")
        self.invocation_state = InvocationState.ENDED
        return self.models.InvokeSucceededEvent()

    def invoke_failed(
        self,
        *,
        reason: str | MISSING = MISSING,
        content: str | MISSING = MISSING,
        content_format: TextContentFormat = "markdown",
    ) -> v1.InvokeFailedEvent:
        """Takes the reason for debugging, and any content to tell the user."""
        self._check_invocation_started()
        self.invocation_state = InvocationState.ENDED
        return self.models.InvokeFailedEvent(
            reason=reason,
            content=MISSING
            if content is MISSING
            else self._text_content(content, content_format),
        )

    def text_block(
        self, content: str, content_format: TextContentFormat = "markdown"
    ) -> v1.TextBlockEvent:
        self._check_invocation_started()
        return self.models.TextBlockEvent(
            block=self.models.TextBlock(
                id=uuid4(), content=self._text_content(content, content_format)
            )
        )

    def text_block_started(
        self, content_format: TextContentFormat = "markdown"
    ) -> v1.TextBlockStartedEvent:
        self._check_invocation_started()
        if self.text_block_id is not None:
            raise RuntimeError("A text block is already in progress")
        self.text_block_id = uuid4()
        return self.models.TextBlockStartedEvent(
            block_id=self.text_block_id, format=content_format
        )

    def text_block_delta(self, delta: str) -> v1.TextBlockDeltaEvent:
        self._check_invocation_started()
        return self.models.TextBlockDeltaEvent(
            block_id=self._started_text_block_id(), delta=delta
        )

    def text_block_ended(self) -> v1.TextBlockEndedEvent:
        self._check_invocation_started()
        block_id = self._started_text_block_id()
        self.text_block_id = None
        return self.models.TextBlockEndedEvent(block_id=block_id)

    def component_block(self, block: BaseModel) -> v1.ComponentBlockEvent:
        self._check_invocation_started()
        return self.models.ComponentBlockEvent.model_validate({"block": block})

    def component_block_started(
        self,
        component_block_type: ComponentBlockType,
        *,
        block_id: UUID | None = None,
    ) -> v1.ComponentBlockStartedEvent:
        """Starts a component block, whose block_id its snapshots and end take.
        Several can be in progress at once. Takes a block_id to use instead of
        a new one."""
        self._check_invocation_started()
        if block_id is None:
            block_id = uuid4()
        elif block_id in self.component_blocks_in_progress:
            raise RuntimeError(f"Component block {block_id} is already in progress")
        self.component_blocks_in_progress[block_id] = component_block_type
        return self.models.ComponentBlockStartedEvent(
            block_id=block_id, component_block_type=component_block_type
        )

    def component_block_snapshot(
        self, block_id: UUID, data: dict[str, object]
    ) -> v1.ComponentBlockSnapshotEvent:
        self._check_invocation_started()
        self._in_progress_component_block_type(block_id)
        return self.models.ComponentBlockSnapshotEvent(block_id=block_id, data=data)

    def component_block_ended(
        self, block_id: UUID, block: BaseModel
    ) -> v1.ComponentBlockEndedEvent:
        self._check_invocation_started()
        component_block_type = self._in_progress_component_block_type(block_id)
        event = self.models.ComponentBlockEndedEvent.model_validate(
            {"block_id": block_id, "block": block.model_copy(update={"id": block_id})}
        )
        if event.block.component_block_type != component_block_type:
            raise RuntimeError(
                f"The {component_block_type} component block {block_id} can't "
                f"end with a {event.block.component_block_type} block"
            )
        del self.component_blocks_in_progress[block_id]
        return event

    def _check_invocation_started(self) -> None:
        if self.invocation_state is not InvocationState.STARTED:
            raise RuntimeError("The invocation has not started or has ended")

    def _started_text_block_id(self) -> UUID:
        if self.text_block_id is None:
            raise RuntimeError("No text block in progress")
        return self.text_block_id

    def _in_progress_component_block_type(self, block_id: UUID) -> ComponentBlockType:
        if block_id not in self.component_blocks_in_progress:
            raise RuntimeError(f"No component block {block_id} in progress")
        return self.component_blocks_in_progress[block_id]

    def _text_content(
        self, content: str, content_format: TextContentFormat
    ) -> v1.TextContent:
        return self.models.TextContent(text=content, format=content_format)


class ComponentBlocks:
    """Creates component blocks, for EventEmitter's component_block and
    component_block_ended to send."""

    def __init__(self, api_version: ApiVersion) -> None:
        self.models = models_for(api_version)

    def guardrail_notice(
        self, content: str, content_format: TextContentFormat = "markdown"
    ) -> v1.GuardrailNoticeComponentBlock:
        return self.models.GuardrailNoticeComponentBlock(
            id=uuid4(),
            data=self.models.GuardrailNoticeComponentBlockData(
                content=self._text_content(content, content_format)
            ),
            fallback_content=self.models.GuardrailNoticeComponentBlockFallbackContent(),
        )

    def out_of_scope_notice(
        self, content: str, content_format: TextContentFormat = "markdown"
    ) -> v1.OutOfScopeNoticeComponentBlock:
        return self.models.OutOfScopeNoticeComponentBlock(
            id=uuid4(),
            data=self.models.OutOfScopeNoticeComponentBlockData(
                content=self._text_content(content, content_format)
            ),
            fallback_content=self.models.OutOfScopeNoticeComponentBlockFallbackContent(),
        )

    def sources_summary(
        self, sources: list[SourcesSummarySource]
    ) -> v1.SourcesSummaryComponentBlock:
        return self.models.SourcesSummaryComponentBlock(
            id=uuid4(),
            data=self.models.SourcesSummaryComponentBlockData(
                sources=[
                    self.models.SourcesSummaryComponentBlockDataSource(
                        url=AnyUrl(source["url"]), title=source["title"]
                    )
                    for source in sources
                ]
            ),
        )

    def _text_content(
        self, content: str, content_format: TextContentFormat
    ) -> v1.TextContent:
        return self.models.TextContent(text=content, format=content_format)


class UpdateEvents:
    def __init__(self, api_version: ApiVersion) -> None:
        self.models = models_for(api_version)

    def guardrail_triggered(
        self,
        source: GuardrailTriggeredSource,
        *,
        clear_assistant_message: bool | MISSING = MISSING,
    ) -> v1.GuardrailTriggeredUpdateEvent:
        return self.models.GuardrailTriggeredUpdateEvent(
            source=source, clear_assistant_message=clear_assistant_message
        )
