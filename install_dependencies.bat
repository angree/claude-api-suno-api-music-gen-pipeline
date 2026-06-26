@echo off
echo ==============================================================
echo  Installing Node.js dependencies (@anthropic-ai/sdk, axios, ...)
echo ==============================================================
npm install
echo.
echo --------------------------------------------------------------
echo  Next: set your API keys before running.
echo    - Claude:  ANTHROPIC_API_KEY env var, or edit 01_music_prompt_generator.js
echo    - Suno:    SUNO_API_KEY     env var, or edit 02 / 03 scripts
echo --------------------------------------------------------------
echo.
@pause
