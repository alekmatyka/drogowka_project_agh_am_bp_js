package SimulationBackend;

import DataModel.JunctionNode;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import java.util.ArrayList;

import static org.junit.jupiter.api.Assertions.*;

class CarTest {

    private JunctionNode createNode(double x, double y) {
        return new JunctionNode(new Coordinate(x, y));
    }

    private Car createCar() {
        return new Car(36.0, new ArrayList<>(), 2, 1, 1.0);
    }

    @Test
    void testConstructor() {
        Car car = createCar();
        assertNotNull(car);
        assertEquals(10.0, car.getSpeed(), 0.0001);
        assertEquals(1, car.getId());
    }

    @Test
    void testSpeedConversionFromKmHToMs() {
        Car car = new Car(72.0, new ArrayList<>(), 2, 5, 1.0);
        assertEquals(20.0, car.getSpeed(), 0.0001);
    }

    @Test
    void testGetId() {
        Car car = new Car(50.0, new ArrayList<>(), 2, 123, 1.0);
        assertEquals(123, car.getId());
    }

    @Test
    void testGetPath() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        path.add(createNode(0, 0));
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertSame(path, car.getPath());
    }

    @Test
    void testGetNextNodeIndexInitially() {
        Car car = createCar();
        assertEquals(1, car.getNextNodeIndex());
    }

    @Test
    void testHasFinishedWithEmptyPath() {
        Car car = createCar();
        assertTrue(car.hasFinished());
    }

    @Test
    void testHasFinishedWithSingleNodePath() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        path.add(createNode(0, 0));
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertTrue(car.hasFinished());
    }

    @Test
    void testGetPreviousPathWithSingleNode() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        JunctionNode node = createNode(0, 0);
        path.add(node);
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertEquals(1, car.getPreviousPath().size());
        assertSame(node, car.getPreviousPath().get(0));
    }

    @Test
    void testGetFurtherPathWithSingleNode() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        path.add(createNode(0, 0));
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertTrue(car.getFurtherPath().isEmpty());
    }

    @Test
    void testSetPathWithSingleNode() {
        Car car = createCar();
        ArrayList<JunctionNode> path = new ArrayList<>();
        JunctionNode node = createNode(10, 20);
        path.add(node);
        assertDoesNotThrow(() -> car.setPath(path));
        assertSame(path, car.getPath());
    }

    @Test
    void testGetFutureNodeWithSingleNode() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        path.add(createNode(0, 0));
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertNull(car.getFutureNode());
    }

    @Test
    void testHasMovedInitially() {
        Car car = createCar();
        assertFalse(car.hasMoved());
    }

    @Test
    void testMoveWithEmptyPath() {
        Car car = createCar();
        assertDoesNotThrow(() -> car.move(1.0, new ArrayList<>()));
        assertTrue(car.hasMoved());
    }

    @Test
    void testMoveWithSingleNodePath() {
        ArrayList<JunctionNode> path = new ArrayList<>();
        path.add(createNode(0, 0));
        Car car = new Car(36.0, path, 2, 1, 1.0);
        assertDoesNotThrow(() -> car.move(1.0, new ArrayList<>()));
        assertTrue(car.hasMoved());
    }

    @Test
    void testReset() {
        Car car = createCar();
        car.move(1.0, new ArrayList<>());
        assertTrue(car.hasMoved());
        car.reset();
        assertFalse(car.hasMoved());
    }

    @Test
    void testGetLength() {
        Car car = createCar();
        assertEquals(4.5, car.getLength(), 0.0001);
    }

    @Test
    void testGetPositionWithEmptyPath() {
        Car car = createCar();
        assertNull(car.getPosition());
    }

    @Test
    void testIsFirstToNodeWithEmptyPath() {
        Car car = createCar();
        JunctionNode node = createNode(0, 0);
        assertFalse(car.isFirstToNode(node));
    }
}
