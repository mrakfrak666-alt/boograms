"""Texts for every error the interface can show: code -> (English, Russian, Ukrainian)."""
from flask import jsonify

ERRORS = {
    "csrf": ("Your session expired. Reload and try again.", "Сессия истекла. Обновите страницу и попробуйте снова.", "Сесія завершилася. Оновіть сторінку та спробуйте ще раз."),
    "sign_in": ("Please sign in to continue.", "Войдите, чтобы продолжить.", "Увійдіть, щоб продовжити."),
    "bad_request": ("Something is wrong with this request.", "Что-то не так с запросом.", "Щось не так із запитом."),
    "not_found": ("Not found.", "Не найдено.", "Не знайдено."),
    "conversation_not_found": ("Conversation not found.", "Чат не найден.", "Чат не знайдено."),
    "user_not_found": ("Enter another Boogram member's username.", "Введите юзернейм другого человека в Boogram.", "Введіть юзернейм іншої людини в Boogram."),
    "display_name": ("Your display name must be 1 to 48 characters.", "Имя должно быть от 1 до 48 символов.", "Ім'я має містити від 1 до 48 символів."),
    "password": ("Choose a password between 10 and 256 characters.", "Пароль должен быть от 10 до 256 символов.", "Пароль має містити від 10 до 256 символів."),
    "invalid_username": (
        "Username must be 5–25 characters, start with an English letter, and contain only English letters, numbers, or underscores.",
        "Юзернейм должен содержать 5–25 символов, начинаться с английской буквы и состоять только из английских букв, цифр и подчёркивания.",
        "Юзернейм має містити 5–25 символів, починатися з англійської літери й складатися лише з англійських літер, цифр і підкреслення."),
    "reserved_username": (
        "This username is reserved for system or administrative accounts.",
        "Этот юзернейм зарезервирован для системных или административных аккаунтов.",
        "Цей юзернейм зарезервований для системних або адміністративних акаунтів."),
    "blocked_username": (
        "This username is not allowed under Boogram's community safety rules.",
        "Этот юзернейм не разрешено использовать по правилам безопасности сообщества Boogram.",
        "Цей юзернейм не дозволений правилами безпеки спільноти Boogram."),
    "impersonating_username": (
        "This username may falsely imply an official account or brand affiliation.",
        "Этот юзернейм может создавать ложное впечатление официального аккаунта или представительства бренда.",
        "Цей юзернейм може створювати хибне враження офіційного акаунта або представництва бренду."),
    "username_taken": ("That username is already in use.", "Этот юзернейм уже занят.", "Цей юзернейм уже зайнятий."),
    "login": ("Username or password is incorrect.", "Неверный юзернейм или пароль.", "Неправильний юзернейм або пароль."),
    "bio": ("Your bio must be 140 characters or shorter.", "«О себе» должно быть не длиннее 140 символов.", "«Про себе» має бути не довше 140 символів."),
    "read_only": ("You can't write in this chat.", "В этот чат нельзя писать.", "У цей чат не можна писати."),
    "not_yours": ("You can only edit your own messages.", "Изменять можно только свои сообщения.", "Змінювати можна лише свої повідомлення."),
    "message_length": ("Messages must be 1 to 2,000 characters.", "Сообщение должно быть от 1 до 2000 символов.", "Повідомлення має містити від 1 до 2000 символів."),
    "file_type": ("This file type isn't supported.", "Такой файл не поддерживается.", "Такий файл не підтримується."),
    "file_size": ("This file is too large.", "Файл слишком большой.", "Файл завеликий."),
    "payments_off": ("Payments are not configured yet.", "Оплата пока не настроена.", "Оплату ще не налаштовано."),
    "payment_amount": ("Choose an integer amount from 1 to 10000 Boo.", "Укажите целое количество от 1 до 10000 Boo.", "Вкажіть ціле число від 1 до 10000 Boo."),
    "not_enough": ("Not enough Boo.", "Недостаточно Boo.", "Недостатньо Boo."),
    "sold_out": ("This gift is sold out.", "Этот подарок распродан.", "Цей подарунок розпродано."),
    "gift_gone": ("This gift is no longer available.", "Этот подарок уже недоступен.", "Цей подарунок уже недоступний."),
    "gift_regular": ("Upgrade this gift first.", "Сначала улучшите этот подарок.", "Спершу покращте цей подарунок."),
    "gift_unique": ("This gift is already upgraded.", "Этот подарок уже улучшен.", "Цей подарунок уже покращено."),
    "gift_max": ("This gift already has the highest level.", "У подарка уже максимальный уровень.", "Подарунок уже має найвищий рівень."),
    "gift_count": ("Choose a different number of gifts.", "Выберите другое количество подарков.", "Виберіть іншу кількість подарунків."),
    "target_cheap": ("Choose a more expensive target.", "Выберите цель подороже.", "Виберіть дорожчу ціль."),
    "target_far": ("This target is too expensive for your stake.", "Цель слишком дорогая для такой ставки.", "Ціль задорога для такої ставки."),
    "odds_changed": ("The odds have changed. Check them and try again.", "Шанс изменился. Проверьте его и попробуйте снова.", "Шанс змінився. Перевірте його та спробуйте ще раз."),
    "bonus_taken": ("You already collected today's bonus.", "Сегодняшний бонус уже получен.", "Сьогоднішній бонус уже отримано."),
    "on_sale": ("This is on sale on Boogment. Take it off sale first.", "Сейчас это продаётся на Boogment. Сначала снимите с продажи.", "Зараз це продається на Boogment. Спершу зніміть із продажу."),
    "name_gone": ("This username is no longer available.", "Этот юзернейм уже недоступен.", "Цей юзернейм уже недоступний."),
    "name_plain": ("Upgrade this username to an NFT first.", "Сначала сделайте этот юзернейм NFT.", "Спершу зробіть цей юзернейм NFT."),
    "name_minted": ("This username is already an NFT.", "Этот юзернейм уже NFT.", "Цей юзернейм уже NFT."),
    "name_main": ("This is your main username. Choose another main one first.", "Это ваш основной юзернейм. Сначала сделайте основным другой.", "Це ваш основний юзернейм. Спершу зробіть основним інший."),
    "name_closed": ("This username cannot be sold: it is reserved or belongs to a brand.", "Этот юзернейм нельзя продавать: он зарезервирован или принадлежит бренду.", "Цей юзернейм не можна продавати: він зарезервований або належить бренду."),
    "lot_closed": ("This lot is already closed.", "Этот лот уже закрыт.", "Цей лот уже закрито."),
    "lot_has_bids": ("Someone has already placed a bid, so the auction must run to its end.", "Уже есть ставки, поэтому аукцион должен дойти до конца.", "Уже є ставки, тому аукціон має дійти до кінця."),
    "own_lot": ("This is yours already.", "Это и так ваше.", "Це й так ваше."),
    "bid_leading": ("Your bid is already the highest.", "Ваша ставка и так самая высокая.", "Ваша ставка й так найвища."),
    "bid_low": ("Someone was faster: the lowest bid has grown.", "Вас опередили: минимальная ставка выросла.", "Вас випередили: мінімальна ставка зросла."),
    "price_range": ("Choose a different amount.", "Укажите другую сумму.", "Вкажіть іншу суму."),
    "price_changed": ("The price has changed. Check it and try again.", "Цена изменилась. Проверьте её и попробуйте снова.", "Ціна змінилася. Перевірте її та спробуйте ще раз."),
    "offer_low": ("This offer is too low.", "Слишком маленькое предложение.", "Замала пропозиція."),
    "offer_limit": ("You have too many open offers. Cancel one of them first.", "У вас слишком много открытых предложений. Сначала отмените одно из них.", "У вас забагато відкритих пропозицій. Спершу скасуйте одну з них."),
    "offer_gone": ("This offer is no longer open.", "Этого предложения уже нет.", "Цієї пропозиції вже немає."),
    "offer_stale": ("The gift has changed since this offer was made.", "Подарок изменился с тех пор, как сделали это предложение.", "Подарунок змінився відтоді, як зробили цю пропозицію."),
    "key_used": ("This request was already used for something else.", "Этот запрос уже использован для другого действия.", "Цей запит уже використано для іншої дії."),
}


class Problem(Exception):
    """Raised inside a view to answer with one of the texts above."""

    def __init__(self, code, status=400):
        super().__init__(code)
        self.code, self.status = code, status


def error_texts(code):
    english, russian, ukrainian = ERRORS[code]
    return {"code": code, "error": english, "error_ru": russian, "error_uk": ukrainian}


def failure(code, status=400):
    return jsonify(error_texts(code)), status
