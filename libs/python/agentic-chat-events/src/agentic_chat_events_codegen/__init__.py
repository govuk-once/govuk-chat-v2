from pathlib import Path

# datamodel-codegen reads the same file, through pyproject.toml.
GENERATED_FILE_HEADER = (
    Path(__file__).with_name("generated_file_header.txt").read_text()
)
