from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from src.deps import get_db
from src.main import app
from src.models import AIModelConfig, Base

client = TestClient(app)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "content",
    [
        "I found 2 photos of money for you.",
        [
            "I found ",
            {"type": "reasoning", "reasoning": "hidden"},
            {"type": "text", "text": "2 photos of money for you."},
        ],
    ],
)
async def test_chat_endpoint_success(content):
    """Test the POST /api/chat/ endpoint with a successful agent response"""

    # Mock the LangGraph agent's ainvoke method
    mock_response = {"messages": [AIMessage(content=content)], "photos": []}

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
        mock_ainvoke.side_effect = Exception("402 RESOURCE_EXHAUSTED. Your prepayment credits are depleted.")
        with patch(
            "src.provider_errors._model_config_for_role",
            return_value={"model_provider": "google_genai", "model_name": "gemini-test"},
        ):
            response = client.post("/api/chat/", json={"message": "hi", "thread_id": "t1"})
    assert response.status_code == 402
    detail = response.json()["detail"]
    assert detail["code"] == "BILLING_REQUIRED"
    detail = detail["message"].lower()
    assert "billing" in detail or "top up" in detail


def test_chat_ollama_404_does_not_show_google_hint():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = RuntimeError("Request failed: Status 404: model 'nomic-embed-text' not found")
        with patch(
            "src.provider_errors._model_config_for_role",
            return_value={"model_provider": "ollama", "model_name": "nomic-embed-text"},
        ):
            response = client.post("/api/chat/", json={"message": "hi", "thread_id": "t2"})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["code"] == "OLLAMA_MODEL_NOT_INSTALLED"
    assert detail["model_name"] == "nomic-embed-text"
    assert "ollama pull nomic-embed-text" in detail["message"].lower()
    assert "gemini" not in detail["message"].lower()


def test_chat_auth_error_returns_401():
    with patch("src.main.agent_app.ainvoke", new_callable=AsyncMock) as mock_ainvoke:
        mock_ainvoke.side_effect = Exception("401 Unauthorized: invalid api key")
        with patch(
            "src.provider_errors._model_config_for_role",
            return_value={"model_provider": "openai", "model_name": "gpt-test"},
        ):
            response = client.post("/api/chat/", json={"message": "hi", "thread_id": "t3"})
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "INVALID_API_KEY"


def test_remote_chat_config_save_reloads_client_with_new_key():
    from src.ai.registry import registry

    old_model = object()
    new_model = object()
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    with TestSession() as db:
        db.add(
            AIModelConfig(
                type="chat",
                mode="remote",
                model_name="gpt-4o",
                model_provider="openai",
                api_key="sk-old-test-key",
                url="https://api.openai.com/v1",
            )
        )
        db.commit()

    previous_override = app.dependency_overrides.get(get_db)
    previous_cache = registry._chat_model
    app.dependency_overrides[get_db] = override_get_db
    registry._chat_model = old_model

    def read_saved_config(role):
        with TestSession() as db:
            return db.query(AIModelConfig).filter_by(type=role).first()

    async def chat_uses_registry(*_args, **_kwargs):
        assert registry.chat_model is new_model
        return {"messages": [AIMessage(content="ok")], "photos": []}

    try:
        with (
            patch.object(registry, "get_model_config", side_effect=read_saved_config),
            patch("langchain.chat_models.init_chat_model", return_value=new_model) as init_model,
            patch("src.main.agent_app.ainvoke", new_callable=AsyncMock, side_effect=chat_uses_registry),
        ):
            save_response = client.put(
                "/api/models/chat",
                json={
                    "mode": "remote",
                    "model_name": "gpt-4o",
                    "model_provider": "openai",
                    "api_key": "sk-new-test-key",
                    "url": "https://api.openai.com/v1",
                },
            )
            chat_response = client.post("/api/chat/", json={"message": "hello"})

        assert save_response.status_code == 200
        assert chat_response.status_code == 200
        assert chat_response.json()["response"] == "ok"
        init_model.assert_called_once()
        assert init_model.call_args.kwargs["api_key"] == "sk-new-test-key"
    finally:
        registry._chat_model = previous_cache
        if previous_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous_override
        engine.dispose()
