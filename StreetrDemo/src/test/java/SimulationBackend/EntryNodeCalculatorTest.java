package SimulationBackend;

import DataModel.EntryNodeRecord;
import DataModel.JunctionNode;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

class EntryNodeCalculatorTest {

    private JunctionNode createNode(double x, double y) {
        return new JunctionNode(new Coordinate(x, y));
    }

    @Test
    void testCalculateEntryNodesWithIsolatedNode() {
        JunctionNode node = createNode(1, 1);
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertEquals(1, result.size());
        assertTrue(result.contains(node));
        assertEquals(1, node.getInPriority());
        assertEquals(1, node.getOutPriority());
    }

    @Test
    void testCalculateEntryNodesSkipsNodeWithLights() {
        JunctionNode node = createNode(1, 1);
        node.setHasLights(true);
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertTrue(result.isEmpty());
    }

    @Test
    void testCalculateEntryNodesSkipsIntersection() {
        JunctionNode node = createNode(1, 1);
        node.addIngoingNode(createNode(0, 1));
        node.addIngoingNode(createNode(2, 1));
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertTrue(result.isEmpty());
    }

    @Test
    void testCalculateEntryNodesSkipsNodeWithMultipleOutgoingNodes() {
        JunctionNode node = createNode(1, 1);
        node.getOutgoingNodes().add(createNode(2, 1));
        node.getOutgoingNodes().add(createNode(3, 1));
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertTrue(result.isEmpty());
    }

    @Test
    void testCalculateEntryNodesSkipsNodeNextToIntersection() {
        JunctionNode intersection = createNode(2, 2);
        intersection.addIngoingNode(createNode(1, 2));
        intersection.addIngoingNode(createNode(3, 2));
        JunctionNode node = createNode(4, 4);
        node.addIngoingNode(intersection);
        List<JunctionNode> nodes = List.of(intersection, node);
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(nodes);
        assertFalse(result.contains(node));
        assertFalse(result.contains(intersection));
    }

    @Test
    void testCalculateEntryNodesSetsPriorities() {
        JunctionNode node = createNode(1, 1);
        EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertEquals(1, node.getInPriority());
        assertEquals(1, node.getOutPriority());
    }

    @Test
    void testCalculateEntryNodesDoesNotModifyPrioritiesWhenSkipped() {
        JunctionNode node = createNode(1, 1);
        node.setHasLights(true);
        node.setInPriority(5);
        node.setOutPriority(7);
        EntryNodeCalculator.CalculateEntryNodes(List.of(node));
        assertEquals(5, node.getInPriority());
        assertEquals(7, node.getOutPriority());
    }

    @Test
    void testCalculateCustom() {
        JunctionNode node1 = createNode(1, 1);
        JunctionNode node2 = createNode(2, 2);
        EntryNodeRecord record1 = new EntryNodeRecord(node1, 3, 5);
        EntryNodeRecord record2 = new EntryNodeRecord(node2, 7, 9);
        Set<EntryNodeRecord> records = Set.of(record1, record2);
        List<JunctionNode> result = EntryNodeCalculator.CalculateCustom(records);
        assertEquals(2, result.size());
        assertTrue(result.contains(node1));
        assertTrue(result.contains(node2));
    }

    @Test
    void testCalculateCustomSetsPriorities() {
        JunctionNode node = createNode(1, 1);
        EntryNodeRecord record = new EntryNodeRecord(node, 4, 8);
        EntryNodeCalculator.CalculateCustom(Set.of(record));
        assertEquals(8, node.getInPriority());
        assertEquals(4, node.getOutPriority());
    }

    @Test
    void testCalculateCustomWithEmptySet() {
        List<JunctionNode> result = EntryNodeCalculator.CalculateCustom(Collections.emptySet());
        assertNotNull(result);
        assertTrue(result.isEmpty());
    }

    @Test
    void testCalculateEntryNodesWithEmptyList() {
        List<JunctionNode> result = EntryNodeCalculator.CalculateEntryNodes(Collections.emptyList());
        assertNotNull(result);
        assertTrue(result.isEmpty());
    }
}
