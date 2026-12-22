package Events;

import DataModel.JunctionNode;
import org.junit.jupiter.api.Test;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RoadCloseEventTest {

    @Test
    void testConstructorSetsAppearanceTime() {
        List<JunctionNode> nodes = new ArrayList<>();
        RoadCloseEvent event = new RoadCloseEvent(10, nodes);
        assertEquals(10, event.getAppearanceTime());
    }

    @Test
    void testConstructorSetsClosedNodes() {
        List<JunctionNode> nodes = new ArrayList<>();
        RoadCloseEvent event = new RoadCloseEvent(15, nodes);
        assertSame(nodes, event.closedNodes);
    }

    @Test
    void testGetClosedNodes() {
        List<JunctionNode> nodes = new ArrayList<>();
        RoadCloseEvent event = new RoadCloseEvent(20, nodes);
        assertNotNull(event.getClosedNodes());
        assertEquals(nodes, event.getClosedNodes());
    }

    @Test
    void testGetClosedNodesReturnsSameList() {
        List<JunctionNode> nodes = new ArrayList<>();
        RoadCloseEvent event = new RoadCloseEvent(25, nodes);
        assertSame(nodes, event.getClosedNodes());
    }
}