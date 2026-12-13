package StreetrDemo.DataModel;

import DataModel.JunctionNode;
import DataModel.StreetFragment;
import DataModel.StreetProperties;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;

import static org.junit.jupiter.api.Assertions.*;

public class StreetFragmentTest {
    @Test
    void calculatesFragmentLengthFromEndpointCoordinates() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(3, 4));
        StreetFragment fragment = new StreetFragment(start, end, null);

        assertEquals(5.0, fragment.getLength(), 1e-9);
    }

    @Test
    void storesStreetProperties() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(1, 0));
        StreetProperties properties = null;
        StreetFragment fragment = new StreetFragment(start, end, properties);

        assertSame(properties, fragment.getStreetProperties());
    }

    @Test
    void countsCarsAtStartAndEndNodes() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(10, 0));
        StreetFragment fragment = new StreetFragment(start, end, null);

        fragment.addCarToFragment(start);
        fragment.addCarToFragment(start);
        fragment.addCarToFragment(end);

        assertEquals(2, fragment.getCarsFromFragment(start));
        assertEquals(1, fragment.getCarsFromFragment(end));
    }

    @Test
    void decrementsCarCountsWhenCarsLeaveFragment() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(10, 0));
        StreetFragment fragment = new StreetFragment(start, end, null);

        fragment.addCarToFragment(start);
        fragment.addCarToFragment(end);
        fragment.removeCarFromFragment(start);
        fragment.removeCarFromFragment(end);

        assertEquals(0, fragment.getCarsFromFragment(start));
        assertEquals(0, fragment.getCarsFromFragment(end));
    }


    @Test
    void recognizesAnotherNodeInstanceWithTheSameEndpointCoordinate() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(10, 0));
        JunctionNode equivalentStart = new JunctionNode(new Coordinate(0, 0));
        StreetFragment fragment = new StreetFragment(start, end, null);

        fragment.addCarToFragment(equivalentStart);

        assertEquals(1, fragment.getCarsFromFragment(start));
    }

    @Test
    void rejectsNodeThatIsNotAnEndpoint() {
        JunctionNode start = new JunctionNode(new Coordinate(0, 0));
        JunctionNode end = new JunctionNode(new Coordinate(10, 0));
        JunctionNode unrelated = new JunctionNode(new Coordinate(20, 0));
        StreetFragment fragment = new StreetFragment(start, end, null);

        assertThrows(IllegalArgumentException.class,
                () -> fragment.addCarToFragment(unrelated));
        assertThrows(IllegalArgumentException.class,
                () -> fragment.removeCarFromFragment(unrelated));
        assertThrows(IllegalArgumentException.class,
                () -> fragment.getCarsFromFragment(unrelated));
    }
}
