# Phase 2 Evaluation Results

Dataset: `36` questions on indexed project (`6b28d9ca47ce6d8bdd1cd27e`). Ragas-style LLM-as-judge sample: `12` per setup using `gemini-3.5-flash-lite`.

| Setup | Hit rate@5 | Faithfulness | Answer Relevancy | Context Precision | Context Recall | Retrieval Latency | E2E Latency | Est. Cost/Q |
|---|---|---|---|---|---|---|---|---|
| Dense only | 94.4% | 0.99 | 1.00 | 0.86 | 0.96 | 24 ms | 2415 ms | $0.00035 |
| Dense + BM25 | 97.2% | 0.96 | 1.00 | 0.77 | 0.97 | 46 ms | 2961 ms | $0.00035 |
| Dense + BM25 + rerank | 94.4% | 1.00 | 1.00 | 0.88 | 1.00 | 1554 ms | 4900 ms | $0.00034 |
