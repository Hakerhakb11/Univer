CREATE OR REPLACE FUNCTION архивировать_удаление_читателя()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    INSERT INTO Архив_читателей (
        Старый_ID_читателя,
        ФИО,
        Номер_билета,
        Дата_удаления,
        Пользователь_БД
    )
    VALUES (
        OLD.ID_Читателя,
        OLD.ФИО,
        OLD.Номер_билета,
        CURRENT_TIMESTAMP,
        CURRENT_USER
    );

    RETURN OLD;
END;
$$;

CREATE TRIGGER trg_архив_удаления_читателя
AFTER DELETE ON Читатели
FOR EACH ROW
EXECUTE FUNCTION архивировать_удаление_читателя();