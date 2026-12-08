from collections.abc import Sequence


async def embed_texts(
    texts: Sequence[str],
) -> tuple[list[list[float]], str]:
    raise NotImplementedError("Text embedding generation has not been implemented.")


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    raise NotImplementedError("Cosine similarity has not been implemented.")
