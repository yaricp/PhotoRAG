from types import SimpleNamespace

import pytest

from src.ai.embedding import _legacy_nomic_attention_mask


def test_nomic_mask_keeps_visible_tokens_and_blocks_padding():
    torch = pytest.importorskip("torch")
    model = SimpleNamespace(dtype=torch.float32)
    mask = torch.tensor([[1, 1, 0], [1, 0, 0]])

    expanded = _legacy_nomic_attention_mask(model, mask, mask.shape)

    assert expanded.shape == (2, 1, 1, 3)
    assert expanded.dtype == torch.float32
    assert expanded[0, 0, 0].tolist() == [0.0, 0.0, torch.finfo(torch.float32).min]
    assert expanded[1, 0, 0].tolist() == [0.0, torch.finfo(torch.float32).min, torch.finfo(torch.float32).min]
