from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from src.main import app

client = TestClient(app)


@pytest.mark.asyncio
async def test_chat_endpoint_success():
    """Test the POST /api/chat/ endpoint with a successful agent response"""

    # Mock the LangGraph agent's ainvoke method
    mock_response = {"messages": [AIMessage(content="I found 2 photos of money for you.")], "photos": []}

    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.return_value = mock_response

        chat_request = {"message": "Find photos about money", "thread_id": "test_thread_123"}

        response = client.post("/api/chat/", json=chat_request)

        assert response.status_code == 200
        data = response.json()
        assert data["response"] == "I found 2 photos of money for you."
        assert data["thread_id"] == "test_thread_123"

        # Verify agent was called with correct inputs
        mock_ainvoke.assert_called_once()
        args, kwargs = mock_ainvoke.call_args
        assert args[0]["messages"][0].content == "Find photos about money"
        assert args[1]["configurable"]["thread_id"] == "test_thread_123"


@pytest.mark.asyncio
async def test_chat_endpoint_persistence():
    """Test that chat endpoint passes the thread_id to the agent"""

    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.return_value = {"messages": [AIMessage(content="Hi")], "photos": []}

        response = client.post("/api/chat/", json={"message": "Hello", "thread_id": "thread_abc"})

        assert response.status_code == 200
        assert response.json()["thread_id"] == "thread_abc"

        # In main.py: ainvoke(inputs, config)
        # So inputs is args[0], config is args[1]
        args, _ = mock_ainvoke.call_args
        assert args[1]["configurable"]["thread_id"] == "thread_abc"


def test_chat_billing_error_returns_402():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = Exception(
            "402 RESOURCE_EXHAUSTED. Your prepayment credits are depleted."
        )
        with patch(
            "src.provider_errors._provider_for_role", return_value="google_genai"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t1"}
            )
    assert response.status_code == 402
    detail = response.json()["detail"].lower()
    assert "billing" in detail or "top up" in detail


def test_chat_ollama_404_does_not_show_google_hint():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = RuntimeError(
            "Request failed: Status 404: model 'nomic-embed-text' not found"
        )
        with patch(
            "src.provider_errors._provider_for_role", return_value="ollama"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t2"}
            )
    assert response.status_code == 422
    detail = response.json()["detail"].lower()
    assert "ollama pull" in detail
    assert "gemini" not in detail


def test_chat_auth_error_returns_401():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = Exception("401 Unauthorized: invalid api key")
        with patch(
            "src.provider_errors._provider_for_role", return_value="openai"
        ):
            response = client.post(
                "/api/chat/", json={"message": "hi", "thread_id": "t3"}
            )
    assert response.status_code == 401
