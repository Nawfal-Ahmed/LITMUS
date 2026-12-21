from typing import AsyncIterator

from .config import get_settings
from .prompts import SYSTEM_PROMPT


async def stream_llm_answer(user_prompt: str) -> AsyncIterator[str]:
    settings = get_settings()
    provider = settings.llm_provider.lower()

    if not settings.llm_api_key:
        raise RuntimeError(
            f"LLM_API_KEY is not configured for provider '{provider}'. Set LLM_API_KEY in .env."
        )

    if provider == "anthropic":
        from anthropic import AsyncAnthropic

        client = AsyncAnthropic(api_key=settings.llm_api_key)
        async with client.messages.stream(
            model=settings.llm_model,
            max_tokens=1200,
            temperature=0.1,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_prompt}],
        ) as stream:
            async for text in stream.text_stream:
                if text:
                    yield text
        return

    if provider in ("openai", "gemini"):
        from openai import AsyncOpenAI

        base_url = (
            "https://generativelanguage.googleapis.com/v1beta/openai/"
            if provider == "gemini"
            else None
        )
        client = AsyncOpenAI(api_key=settings.llm_api_key, base_url=base_url)
        stream = await client.chat.completions.create(
            model=settings.llm_model,
            temperature=0.1,
            max_tokens=1200,
            stream=True,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content if chunk.choices else None
            if delta:
                yield delta
        return

    raise RuntimeError(
        f"Unsupported LLM_PROVIDER: {provider}. Use 'anthropic', 'openai', or 'gemini'."
    )


async def generate_llm_text(
    user_prompt: str,
    system_prompt: str = SYSTEM_PROMPT,
    max_tokens: int = 1800,
    temperature: float = 0.2,
) -> str:
    """Non-streaming LLM completion used for structured JSON scoring and overviews."""
    settings = get_settings()
    provider = settings.llm_provider.lower()

    if not settings.llm_api_key:
        raise RuntimeError(
            f"LLM_API_KEY is not configured for provider '{provider}'. Set LLM_API_KEY in .env."
        )

    if provider == "anthropic":
        from anthropic import AsyncAnthropic

        client = AsyncAnthropic(api_key=settings.llm_api_key)
        res = await client.messages.create(
            model=settings.llm_model,
            max_tokens=max_tokens,
            temperature=temperature,
            system=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
        )
        return "".join(block.text for block in res.content if getattr(block, "type", "") == "text")

    if provider in ("openai", "gemini"):
        from openai import AsyncOpenAI

        base_url = (
            "https://generativelanguage.googleapis.com/v1beta/openai/"
            if provider == "gemini"
            else None
        )
        client = AsyncOpenAI(api_key=settings.llm_api_key, base_url=base_url)
        res = await client.chat.completions.create(
            model=settings.llm_model,
            temperature=temperature,
            max_tokens=max_tokens,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        return res.choices[0].message.content or ""

    raise RuntimeError(
        f"Unsupported LLM_PROVIDER: {provider}. Use 'anthropic', 'openai', or 'gemini'."
    )
