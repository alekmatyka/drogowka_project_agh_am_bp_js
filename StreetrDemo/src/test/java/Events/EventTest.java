package Events;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

public class EventTest {

    @Test
    void testConstructor() {
        int time = 10;
        Event event = new Event(time);
        assertEquals(10, event.getAppearanceTime());
    }

    @Test
    void testGetAppearanceTime() {
        int time = 15;
        Event event = new Event(time);
        int result = event.getAppearanceTime();
        assertEquals(15, result);
    }
}