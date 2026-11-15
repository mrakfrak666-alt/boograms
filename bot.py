import json
import logging
import os

from dotenv import load_dotenv

from telegram import KeyboardButton, ReplyKeyboardMarkup, Update, WebAppInfo
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)
load_dotenv()


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    mini_app_url = os.environ.get("MINI_APP_URL", "").strip()
    if not mini_app_url.startswith("https://"):
        await update.effective_message.reply_text(
            "The Mini App is not configured yet. Set MINI_APP_URL to its public HTTPS URL, "
            "then restart the bot."
        )
        return

    keyboard = [[KeyboardButton("Open message form", web_app=WebAppInfo(url=mini_app_url))]]
    await update.effective_message.reply_text(
        "Write up to three messages in the form and send them here.",
        reply_markup=ReplyKeyboardMarkup(keyboard, resize_keyboard=True),
    )


async def receive_form(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    raw_data = update.effective_message.web_app_data.data
    try:
        payload = json.loads(raw_data)
        messages = payload.get("messages", [])
        if not isinstance(messages, list):
            raise ValueError("messages must be a list")
    except (json.JSONDecodeError, AttributeError, ValueError):
        logger.warning("Received invalid Mini App data")
        await update.effective_message.reply_text("Sorry, I couldn't read that form. Please try again.")
        return

    non_empty = [str(message).strip() for message in messages[:3] if str(message).strip()]
    if not non_empty:
        await update.effective_message.reply_text("Nothing was entered. Open the form when you're ready.")
        return

    formatted = "\n\n".join(f"{index}. {text}" for index, text in enumerate(non_empty, start=1))
    await update.effective_message.reply_text(f"Your messages:\n\n{formatted}")


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.effective_message.reply_text("Use /start to open the three-message form.")


def main() -> None:
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token:
        raise RuntimeError("BOT_TOKEN is missing. Copy .env.example to .env and add your bot token.")

    application = Application.builder().token(token).build()
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(MessageHandler(filters.StatusUpdate.WEB_APP_DATA, receive_form))
    logger.info("Starting Telegram bot polling")
    application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
