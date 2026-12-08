"""Deterministic transformations offered by the cleaning screen."""
import pandas as pd


def preset_expression(instruction: str, frame: pd.DataFrame) -> str | None:
    instruction = " ".join(instruction.lower().split()).rstrip(".")
    fixed = {
        "remove duplicate rows": "df.drop_duplicates()",
        "remove duplicates": "df.drop_duplicates()",
        "drop rows with any null values": "df.dropna()",
        "fill missing numeric values with column mean": "df.fillna(df.mean(numeric_only=True))",
        "fill missing numeric values with column median": "df.fillna(df.median(numeric_only=True))",
        "forward fill missing values": "df.ffill()",
        "drop columns where all values are the same": "df.loc[:, df.nunique(dropna=False) > 1]",
        "convert columns to their best inferred types": "df.convert_dtypes()",
    }
    if instruction == "fill all missing values with 0":
        replacements = {}
        for name, column in frame.items():
            if pd.api.types.is_datetime64_any_dtype(column):
                continue
            if pd.api.types.is_string_dtype(column):
                replacements[name] = "0"
            elif pd.api.types.is_bool_dtype(column):
                replacements[name] = False
            else:
                replacements[name] = 0
        return f"df.fillna({replacements!r})"
    string_methods = {
        "strip leading and trailing whitespace from all string columns": "strip",
        "convert all string columns to lowercase": "lower",
    }
    if instruction in string_methods:
        updates = [
            f"{name!r}: df[{name!r}].str.{string_methods[instruction]}()"
            for name, column in frame.items()
            if pd.api.types.infer_dtype(column.dropna()) == "string"
        ]
        return "df.assign(**{" + ", ".join(updates) + "})"
    return fixed.get(instruction)
