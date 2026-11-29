def message_content_text(content: object) -> str:
    """Join visible text fragments from a provider's message content."""
    if isinstance(content, str):
        return content
    if not isinstance(content, list):
        return ""
    fragments = []
    for block in content:
        if isinstance(block, str):
            fragments.append(block)
        elif isinstance(block, dict) and block.get("type") == "text" and isinstance(block.get("text"), str):
            fragments.append(block["text"])
    return "".join(fragments)
