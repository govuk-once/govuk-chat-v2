from typing import Self

from jsonpointer import resolve_pointer
from pydantic import BaseModel, ConfigDict, model_validator
from pydantic.alias_generators import to_camel


class AgentEventModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        alias_generator=to_camel,
        validate_by_name=True,
        serialize_by_alias=True,
        use_attribute_docstrings=True,
        # So that setting a field after creating a model is checked too, such
        # as a component block's fallback_content.
        validate_assignment=True,
    )

    @model_validator(mode="after")
    def check_fallback_content_points_to_text(self) -> Self:
        if getattr(self, "type", None) != "componentBlock":
            return self

        # Read from JSON, as the fields are declared on the generated models.
        block = self.model_dump(mode="json")
        fallback_content = block.get("fallbackContent")
        if fallback_content is None or fallback_content["type"] != "jsonPointer":
            return self

        # With a default, it returns that rather than raising an error that
        # quotes the block, which can hold conversation content.
        target = resolve_pointer(block, fallback_content["pointer"], None)

        # The block has been validated by now, so an object in it typed as text
        # content is valid text content.
        if not isinstance(target, dict) or target.get("type") != "textContent":
            raise ValueError(
                "fallback_content must resolve to a TextContent object, relative "
                "to the object it is defined in"
            )
        return self
