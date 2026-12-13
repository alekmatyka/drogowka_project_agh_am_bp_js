package StreetrDemo.DataModel;

import DataModel.JunctionNode;
import DataModel.StreetModel;
import Events.Event;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;

public class StreetModelTest {

    @Test
    void getOrCreateNodeCreatesNodeWhenCoordinateIsNew() {
        StreetModel model = new StreetModel();
        Coordinate coordinate = new Coordinate(10, 20);

        JunctionNode node = model.getOrCreateNode(coordinate);

        assertNotNull(node);
        assertEquals(coordinate, node.getCoordinate());
        assertEquals(1, model.getNodeCount());
        assertTrue(model.doesNodeExistsAtCoordinate(coordinate));
    }

    @Test
    void getOrCreateNodeReturnsExistingNodeForSameCoordinate() {
        StreetModel model = new StreetModel();
        JunctionNode first = model.getOrCreateNode(new Coordinate(10, 20));

        JunctionNode second = model.getOrCreateNode(new Coordinate(10, 20));

        assertSame(first, second);
        assertEquals(1, model.getNodeCount());
    }

    @Test
    void getOrCreateNodeCreatesDifferentNodesForDifferentCoordinates() {
        StreetModel model = new StreetModel();

        JunctionNode first = model.getOrCreateNode(new Coordinate(10, 20));
        JunctionNode second = model.getOrCreateNode(new Coordinate(10, 21));

        assertNotSame(first, second);
        assertEquals(2, model.getNodeCount());
    }

    @Test
    void addEventStoresEvent() {
        StreetModel model = new StreetModel();
        Event event = mock(Event.class);

        model.addEvent(event);

        assertEquals(1, model.getEvents().size());
        assertSame(event, model.getEvents().get(0));
    }
}
