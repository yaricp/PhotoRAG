from types import SimpleNamespace
from unittest.mock import Mock, patch

from src import install


def test_chat_installs_saved_model_even_when_role_is_already_ready():
    db = Mock()
    tokenizer = Mock()
    model = Mock()
    transformers = SimpleNamespace(AutoTokenizer=tokenizer, AutoModelForCausalLM=model)
    settings = {"setup_installed_model_chat": "Qwen/Qwen3-0.6B"}

    def save_setting(_, key, value):
        settings[key] = value

    with (
        patch.object(
            install,
            "get_model_config",
            return_value=SimpleNamespace(mode="local", model_name="Qwen/Qwen3-1.7B"),
            create=True,
        ),
        patch.object(install, "get_model_status", return_value="ready"),
        patch.object(install, "get_setting", side_effect=lambda _, key: settings.get(key)),
        patch.object(install, "set_setting", side_effect=save_setting),
        patch.object(install, "update_model_status"),
        patch.dict("sys.modules", {"transformers": transformers}),
    ):
        install.install_chat(db)
        install.install_chat(db)

    tokenizer.from_pretrained.assert_called_once_with("Qwen/Qwen3-1.7B")
    model.from_pretrained.assert_called_once_with("Qwen/Qwen3-1.7B")
