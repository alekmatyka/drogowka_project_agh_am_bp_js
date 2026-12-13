package StreetrDemo.util;

import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import util.PreprocessingTrafficLight;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

public class PreprocessingTrafficLightTest {

    private final Point point = new GeometryFactory().createPoint(new Coordinate(19.92, 50.06));

    @Test
    void keepsIdAndLocation() {
        PreprocessingTrafficLight light = new PreprocessingTrafficLight(point, "node/1");

        assertEquals("node/1", light.getId());
        assertSame(point, light.getLoaction());
        assertEquals(new Coordinate(19.92, 50.06), light.getCoordinate());
        assertTrue(light.getDirections().isEmpty());
    }

    @Test
    void addDirectionIgnoresDuplicates() {
        PreprocessingTrafficLight light = new PreprocessingTrafficLight(point, "node/1");

        light.addDirection(new Coordinate(1, 2));
        light.addDirection(new Coordinate(3, 4));
        light.addDirection(new Coordinate(1, 2));

        assertEquals(List.of(new Coordinate(1, 2), new Coordinate(3, 4)), light.getDirections());
    }

    @Test
    void toStringShowsLocationAndDirections() {
        PreprocessingTrafficLight light = new PreprocessingTrafficLight(point, "node/1");
        light.addDirection(new Coordinate(1, 2));

        String text = light.toString();

        assertTrue(text.contains("19.92"));
        assertTrue(text.contains("directions="));
    }
}
