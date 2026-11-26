"""Load local embeddings with compatibility for the Nomic encoder."""

from types import MethodType


def _legacy_nomic_attention_mask(model, attention_mask, input_shape):
    # Nomic uses a bidirectional additive mask (zero for visible tokens).
    if attention_mask.ndim == 2:
        attention_mask = attention_mask[:, None, None, :]
    elif attention_mask.ndim == 3:
        attention_mask = attention_mask[:, None, :, :]
    else:
        raise ValueError(f"Unsupported Nomic attention mask shape: {attention_mask.shape}")
    import torch

    dtype = model.dtype
    return (1.0 - attention_mask.to(dtype=dtype)) * torch.finfo(dtype).min


def load_local_embedder(model_name: str):
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(model_name, trust_remote_code=True)
    for module in model.modules():
        if type(module).__name__ == "NomicBertModel" and not hasattr(module, "get_extended_attention_mask"):
            module.get_extended_attention_mask = MethodType(_legacy_nomic_attention_mask, module)
    return model
