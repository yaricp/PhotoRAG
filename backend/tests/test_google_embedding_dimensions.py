from src.vector_db_services import get_embedding_dimension


def test_gemini_embedding_001_uses_its_3072_dimensions():
    assert get_embedding_dimension("gemini-embedding-001") == 3072
