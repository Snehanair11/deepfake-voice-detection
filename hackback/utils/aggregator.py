def aggregate_results(chunk_results: list) -> dict:
    """
    Aggregate chunk-level predictions to final label + confidence
    """
    if not chunk_results:
        return {"final_label": None, "final_confidence": 0.0}

    labels = [r["label"] for r in chunk_results]
    final_label = max(set(labels), key=labels.count)
    avg_confidence = sum([r["confidence"] for r in chunk_results]) / len(chunk_results)

    return {
        "final_label": final_label,
        "final_confidence": round(avg_confidence, 3)
    }
