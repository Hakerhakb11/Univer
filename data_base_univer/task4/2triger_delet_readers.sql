CREATE OR REPLACE FUNCTION архивировать_и_удалить_читателя()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    DELETE FROM Штрафы
    WHERE ID_Сдачи IN (
        SELECT Журнал_сдачи.ID_Сдачи
        FROM Журнал_сдачи
        JOIN Журнал_выдачи ON Журнал_сдачи.ID_Выдачи = Журнал_выдачи.ID_Выдачи
        WHERE Журнал_выдачи.ID_Читателя = OLD.ID_Читателя
    );

    DELETE FROM Журнал_сдачи
    WHERE ID_Выдачи IN (
        SELECT ID_Выдачи
        FROM Журнал_выдачи
        WHERE ID_Читателя = OLD.ID_Читателя
    );

    DELETE FROM Журнал_выдачи
    WHERE ID_Читателя = OLD.ID_Читателя;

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

DROP TRIGGER IF EXISTS trg_архив_удаления_читателя ON Читатели;

CREATE TRIGGER trg_архив_удаления_читателя
BEFORE DELETE ON Читатели
FOR EACH ROW
EXECUTE FUNCTION архивировать_и_удалить_читателя();