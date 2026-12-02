-- Historia płatności: cena, okres, pierwsza płatność i dezaktywacja przechodzą
-- z "subscriptions" do nowej tabeli "payments" (po jednym wpisie na subskrypcję).

-- CreateTable
CREATE TABLE "payments" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "start_date" DATETIME NOT NULL,
    "end_date" DATETIME,
    "price" REAL NOT NULL,
    "period" TEXT NOT NULL,
    CONSTRAINT "payments_user_id_subscription_id_fkey" FOREIGN KEY ("user_id", "subscription_id") REFERENCES "subscriptions" ("user_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Przeniesienie danych. Dezaktywacja przed pierwszą płatnością: wpis bez płatności (start = koniec).
INSERT INTO "payments" ("user_id", "subscription_id", "position", "start_date", "end_date", "price", "period")
SELECT "user_id", "id", 0,
       CASE WHEN "deactivated_at" IS NOT NULL AND "deactivated_at" < "first_payment" THEN "deactivated_at" ELSE "first_payment" END,
       "deactivated_at", "price", "period"
FROM "subscriptions";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_subscriptions" (
    "user_id" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "color_hex" INTEGER NOT NULL,

    PRIMARY KEY ("user_id", "id"),
    CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_subscriptions" ("user_id", "id", "position", "name", "category", "symbol", "color_hex")
SELECT "user_id", "id", "position", "name", "category", "symbol", "color_hex" FROM "subscriptions";
DROP TABLE "subscriptions";
ALTER TABLE "new_subscriptions" RENAME TO "subscriptions";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "payments_user_id_subscription_id_position_key" ON "payments"("user_id", "subscription_id", "position");
