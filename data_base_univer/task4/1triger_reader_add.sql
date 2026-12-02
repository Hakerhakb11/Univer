CREATE OR REPLACE FUNCTION проверить_возраст_читателя()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_возраст INT;
BEGIN
    v_возраст := EXTRACT(YEAR FROM AGE(CURRENT_DATE, NEW.Дата_рождения));

    IF v_возраст > 90 THEN
        RAISE EXCEPTION 'Ошибка возраста пользователя'
    END IF;

    RETURN NEW;
END;
$$;



CREATE TRIGGER trg_проверка_возраста_читателя
BEFORE INSERT ON Читатели
FOR EACH ROW
EXECUTE FUNCTION проверить_возраст_читателя();