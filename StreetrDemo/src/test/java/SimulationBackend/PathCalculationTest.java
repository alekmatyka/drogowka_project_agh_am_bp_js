package SimulationBackend;

import DataModel.JunctionNode;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import static org.junit.jupiter.api.Assertions.*;

class PathCalculationTest {

    private JunctionNode createNode(double x, double y) {
        return new JunctionNode(new Coordinate(x, y));
    }

    @Test
    void testConstructor() {
        JunctionNode node = createNode(0, 0);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        assertNotNull(calculator);
        assertEquals(1, calculator.G.size());
        assertSame(node, calculator.G.getFirst());
    }

    @Test
    void testConstructorWithEmptyList() {
        PathCalculation calculator = new PathCalculation(new ArrayList<>(), 0.5, new Random(123));
        assertNotNull(calculator);
        assertTrue(calculator.G.isEmpty());
    }

    @Test
    void testConstructorCopiesNodeList() {
        JunctionNode node = createNode(0, 0);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        nodes.clear();
        assertEquals(1, calculator.G.size());
    }

    @Test
    void testCalculatePathWithNullStart() {
        JunctionNode end = createNode(10, 10);
        PathCalculation calculator = new PathCalculation(new ArrayList<>(), 0.5, new Random(123));
        assertTrue(calculator.CalculatePath(null, end).isEmpty());
    }

    @Test
    void testCalculatePathWithNullEnd() {
        JunctionNode start = createNode(0, 0);
        PathCalculation calculator = new PathCalculation(new ArrayList<>(), 0.5, new Random(123));
        assertTrue(calculator.CalculatePath(start, null).isEmpty());
    }

    @Test
    void testCalculatePathWithBothEndpointsNull() {
        PathCalculation calculator = new PathCalculation(new ArrayList<>(), 0.5, new Random(123));
        assertTrue(calculator.CalculatePath(null, null).isEmpty());
    }

    @Test
    void testCalculatePathWithEmptyGraph() {
        JunctionNode start = createNode(0, 0);
        JunctionNode end = createNode(10, 10);
        PathCalculation calculator = new PathCalculation(new ArrayList<>(), 0.5, new Random(123));
        assertTrue(calculator.CalculatePath(start, end).isEmpty());
    }

    @Test
    void testCalculatePathWithoutConnection() {
        JunctionNode start = createNode(0, 0);
        JunctionNode end = createNode(10, 10);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(start);
        nodes.add(end);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        assertTrue(calculator.CalculatePath(start, end).isEmpty());
    }

    @Test
    void testRemoveNodes() {
        JunctionNode node1 = createNode(0, 0);
        JunctionNode node2 = createNode(10, 10);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node1);
        nodes.add(node2);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        calculator.removeNodes(List.of(node1), new ArrayList<>());
        assertEquals(1, calculator.G.size());
        assertTrue(calculator.G.contains(node2));
        assertFalse(calculator.G.contains(node1));
    }

    @Test
    void testRemoveNodesWithEmptyList() {
        JunctionNode node = createNode(0, 0);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        calculator.removeNodes(new ArrayList<>(), new ArrayList<>());
        assertEquals(1, calculator.G.size());
        assertTrue(calculator.G.contains(node));
    }

    @Test
    void testRemoveNodesWithNodeNotInGraph() {
        JunctionNode node1 = createNode(0, 0);
        JunctionNode node2 = createNode(10, 10);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node1);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        calculator.removeNodes(List.of(node2), new ArrayList<>());
        assertEquals(1, calculator.G.size());
        assertTrue(calculator.G.contains(node1));
    }

    @Test
    void testRemoveAllNodes() {
        JunctionNode node1 = createNode(0, 0);
        JunctionNode node2 = createNode(10, 10);
        List<JunctionNode> nodes = new ArrayList<>();
        nodes.add(node1);
        nodes.add(node2);
        PathCalculation calculator = new PathCalculation(nodes, 0.5, new Random(123));
        calculator.removeNodes(List.of(node1, node2), new ArrayList<>());
        assertTrue(calculator.G.isEmpty());
    }
}
