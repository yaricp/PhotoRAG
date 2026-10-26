from unittest.mock import patch

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

from src.graphs import ai_agent


def test_call_model_does_not_log_conversation_content():
    secret_text = "private conversation text"
    response = AIMessage(content="ok")

    with (
        patch("src.ai.registry.registry") as registry,
        patch.object(ai_agent.logger, "info") as log_info,
    ):
        registry.chat_model.bind_tools.return_value.invoke.return_value = response
        result = ai_agent.call_model({"messages": [SystemMessage(content="system"), HumanMessage(content=secret_text)]})

    assert result == {"messages": [response]}
    assert all(secret_text not in repr(call.args) for call in log_info.call_args_list)
