from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class AgentEventModel(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        alias_generator=to_camel,
        validate_by_name=True,
        serialize_by_alias=True,
        use_attribute_docstrings=True,
    )
