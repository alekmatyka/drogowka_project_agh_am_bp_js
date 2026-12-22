package SimulationBackend;

import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;

import static org.junit.jupiter.api.Assertions.*;

class Vector2dTest {

    @Test
    void testConstructorWithXY() {
        Vector2d vector = new Vector2d(3.0, 4.0);
        assertEquals(3.0, vector.getX());
        assertEquals(4.0, vector.getY());
    }

    @Test
    void testConstructorWithCoordinate() {
        Coordinate coordinate = new Coordinate(5.0, 7.0);
        Vector2d vector = new Vector2d(coordinate);
        assertEquals(5.0, vector.getX());
        assertEquals(7.0, vector.getY());
    }

    @Test
    void testFromPoints() {
        Coordinate start = new Coordinate(2.0, 3.0);
        Coordinate end = new Coordinate(7.0, 9.0);
        Vector2d vector = Vector2d.fromPoints(start, end);
        assertEquals(5.0, vector.getX());
        assertEquals(6.0, vector.getY());
    }

    @Test
    void testNormalize() {
        Vector2d vector = new Vector2d(3.0, 4.0);
        Vector2d normalized = vector.normalize();
        assertEquals(0.6, normalized.getX(), 0.000001);
        assertEquals(0.8, normalized.getY(), 0.000001);
    }

    @Test
    void testNormalizeZeroVector() {
        Vector2d vector = new Vector2d(0.0, 0.0);
        Vector2d normalized = vector.normalize();
        assertEquals(0.0, normalized.getX());
        assertEquals(0.0, normalized.getY());
    }

    @Test
    void testMultiply() {
        Vector2d vector = new Vector2d(2.0, 3.0);
        Vector2d result = vector.multiply(2.0);
        assertEquals(4.0, result.getX());
        assertEquals(6.0, result.getY());
        assertEquals(2.0, vector.getX());
        assertEquals(3.0, vector.getY());
    }

    @Test
    void testAdd() {
        Vector2d vector = new Vector2d(2.0, 3.0);
        Vector2d other = new Vector2d(4.0, 5.0);
        vector.add(other);
        assertEquals(6.0, vector.getX());
        assertEquals(8.0, vector.getY());
    }

    @Test
    void testDistance() {
        Vector2d vector1 = new Vector2d(0.0, 0.0);
        Vector2d vector2 = new Vector2d(3.0, 4.0);
        assertEquals(5.0, vector1.distance(vector2));
    }

    @Test
    void testGettersAndSetters() {
        Vector2d vector = new Vector2d(1.0, 2.0);
        vector.setX(10.0);
        vector.setY(20.0);
        assertEquals(10.0, vector.getX());
        assertEquals(20.0, vector.getY());
    }

    @Test
    void testToString() {
        Vector2d vector = new Vector2d(3.0, 4.0);
        assertEquals("Pos(3.0, 4.0)", vector.toString());
    }

    @Test
    void testCalculateCos() {
        Vector2d vector1 = new Vector2d(1.0, 0.0);
        Vector2d vector2 = new Vector2d(0.0, 1.0);
        assertEquals(0.0, Vector2d.calculateCos(vector1, vector2), 0.000001);
    }

    @Test
    void testCalculateCosWithZeroVector() {
        Vector2d vector1 = new Vector2d(0.0, 0.0);
        Vector2d vector2 = new Vector2d(1.0, 0.0);
        assertEquals(1.0, Vector2d.calculateCos(vector1, vector2));
    }

    @Test
    void testCrossProduct() {
        Vector2d vector1 = new Vector2d(2.0, 3.0);
        Vector2d vector2 = new Vector2d(4.0, 5.0);
        assertEquals(-2.0, Vector2d.crossProduct(vector1, vector2));
    }
}
