from typing import Literal
from uuid import UUID, uuid4

from pydantic import AnyUrl, BaseModel

from agentic_chat_events.events.metadata import ApiVersion, models_for

type TextFormat = Literal["markdown", "plain"]

type ComponentBlockType = Literal[
    "guardrailNotice", "outOfScopeNotice", "sourcesSummary"
]


class EventEmitter:
    """Creates one invocation's events, filling in what repeats between them,
    such as the invocation's id and each block's id."""

    def __init__(self, api_version: ApiVersion, invoke_id: str) -> None:
        self.models = models_for(api_version)
        self.invoke_id = invoke_id
        self.component_blocks = ComponentBlocks(api_version)
        self.update_events = UpdateEvents(api_version)
        self.text_block_id: UUID | None = None
        self.component_blocks_in_progress: dict[UUID, ComponentBlockType] = {}

    @property
    def text_block_in_progress(self) -> bool:
        return self.text_block_id is not None

    def invoke_started(self):
        return self.models.InvokeStartedEvent(invoke_id=self.invoke_id)

    def invoke_succeeded(self):
        if self.text_block_in_progress or self.component_blocks_in_progress:
            raise RuntimeError("Blocks are still in progress")
        return self.models.InvokeSucceededEvent()

    def invoke_failed(self, reason: str):
        return self.models.InvokeFailedEvent(reason=reason)

    def text_block(self, text: str, text_format: TextFormat = "markdown"):
        return self.models.TextBlockEvent(
            block=self.models.TextBlock(
                id=uuid4(), content=self._text_content(text, text_format)
            )
        )

    def text_block_started(self, text_format: TextFormat = "markdown"):
        if self.text_block_id is not None:
            raise RuntimeError("A text block is already in progress")
        self.text_block_id = uuid4()
        return self.models.TextBlockStartedEvent(
            block_id=self.text_block_id, format=text_format
        )

    def text_block_delta(self, delta: str):
        return self.models.TextBlockDeltaEvent(
            block_id=self._started_text_block_id(), delta=delta
        )

    def text_block_ended(self):
        block_id = self._started_text_block_id()
        self.text_block_id = None
        return self.models.TextBlockEndedEvent(block_id=block_id)

    def component_block(self, block: BaseModel):
        return self.models.ComponentBlockEvent.model_validate({"block": block})

    def component_block_started(self, component_block_type: ComponentBlockType):
        """Starts a component block, whose block_id its snapshots and end take.
        Several can be in progress at once."""
        block_id = uuid4()
        self.component_blocks_in_progress[block_id] = component_block_type
        return self.models.ComponentBlockStartedEvent(
            block_id=block_id, component_block_type=component_block_type
        )

    def component_block_snapshot(self, block_id: UUID, data: dict[str, object]):
        self._in_progress_component_block_type(block_id)
        return self.models.ComponentBlockSnapshotEvent(block_id=block_id, data=data)

    def component_block_ended(self, block_id: UUID, block: BaseModel):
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

    def _started_text_block_id(self) -> UUID:
        if self.text_block_id is None:
            raise RuntimeError("No text block in progress")
        return self.text_block_id

    def _in_progress_component_block_type(self, block_id: UUID) -> ComponentBlockType:
        if block_id not in self.component_blocks_in_progress:
            raise RuntimeError(f"No component block {block_id} in progress")
        return self.component_blocks_in_progress[block_id]

    def _text_content(self, text: str, text_format: TextFormat):
        return self.models.TextContent(text=text, format=text_format)


class ComponentBlocks:
    """Creates component blocks, for EventEmitter's component_block and
    component_block_ended to send."""

    def __init__(self, api_version: ApiVersion) -> None:
        self.models = models_for(api_version)

    def guardrail_notice(self, text: str, text_format: TextFormat = "markdown"):
        return self.models.GuardrailNoticeComponentBlock(
            id=uuid4(),
            data=self.models.GuardrailNoticeComponentBlockData(
                content=self._text_content(text, text_format)
            ),
        )

    def out_of_scope_notice(self, text: str, text_format: TextFormat = "markdown"):
        return self.models.OutOfScopeNoticeComponentBlock(
            id=uuid4(),
            data=self.models.OutOfScopeNoticeComponentBlockData(
                content=self._text_content(text, text_format)
            ),
        )

    def sources_summary(self, sources: list[tuple[str, str]]):
        """Takes each source as a (url, title) pair."""
        return self.models.SourcesSummaryComponentBlock(
            id=uuid4(),
            data=self.models.SourcesSummaryComponentBlockData(
                sources=[
                    self.models.SourcesSummaryComponentBlockDataSource(
                        url=AnyUrl(url), title=title
                    )
                    for url, title in sources
                ]
            ),
        )

    def _text_content(self, text: str, text_format: TextFormat):
        return self.models.TextContent(text=text, format=text_format)


class UpdateEvents:
    def __init__(self, api_version: ApiVersion) -> None:
        self.models = models_for(api_version)

    def guardrail_triggered(self, source: Literal["userMessage", "assistantMessage"]):
        return self.models.GuardrailTriggeredUpdateEvent(source=source)
