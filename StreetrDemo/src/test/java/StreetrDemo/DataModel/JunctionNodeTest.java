package StreetrDemo.DataModel;

import DataModel.JunctionNode;
import DataModel.StreetFragment;
import DataModel.trafficResolvers.TrafficResolver;
import SimulationBackend.Car;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

public class JunctionNodeTest {
    @Test
    void storesAndReturnsCoordinate() {
        Coordinate coordinate = new Coordinate(12, 34);
        JunctionNode node = new JunctionNode(coordinate);

        assertSame(coordinate, node.getCoordinate());
    }

    @Test
    void nodesWithEqualCoordinatesAreEqualAndHaveSameHashCode() {
        JunctionNode first = new JunctionNode(new Coordinate(12, 34));
        JunctionNode second = new JunctionNode(new Coordinate(12, 34));

        assertEquals(first, second);
        assertEquals(first.hashCode(), second.hashCode());
    }

    @Test
    void managesIncomingAndOutgoingNeighbours() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        JunctionNode incoming = new JunctionNode(new Coordinate(-1, 0));
        JunctionNode outgoing = new JunctionNode(new Coordinate(1, 0));

        node.addIngoingNode(incoming);
        node.getOutgoingNodes().add(outgoing);

        assertEquals(Set.of(incoming), node.getIngoingNodes());
        assertEquals(Set.of(outgoing), node.getOutgoingNodes());

        node.removeIngoingNode(incoming);
        node.removeOutgoingNode(outgoing);

        assertTrue(node.getIngoingNodes().isEmpty());
        assertTrue(node.getOutgoingNodes().isEmpty());
    }

    @Test
    void storesStreetFragmentForNeighbour() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        JunctionNode neighbour = new JunctionNode(new Coordinate(1, 0));
        StreetFragment fragment = mock(StreetFragment.class);

        node.addStreet(fragment, neighbour);

        assertSame(fragment, node.getStreetsMap().get(neighbour));
    }

    @Test
    void managesApproachingCars() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        Car car = mock(Car.class);

        node.addCar(car);
        assertTrue(node.getApproachingCars().contains(car));

        node.removeCar(car);
        assertFalse(node.getApproachingCars().contains(car));
    }

    @Test
    void getApproachingCarsFromReturnsOnlyCarsFromRequestedPreviousNodes() {
        JunctionNode junction = new JunctionNode(new Coordinate(0, 0));
        JunctionNode requestedPreviousNode = new JunctionNode(new Coordinate(-1, 0));
        JunctionNode otherPreviousNode = new JunctionNode(new Coordinate(0, -1));

        Car matchingCar = mock(Car.class);
        Car otherCar = mock(Car.class);
        when(matchingCar.previousNode()).thenReturn(requestedPreviousNode);
        when(otherCar.previousNode()).thenReturn(otherPreviousNode);
        junction.addCar(matchingCar);
        junction.addCar(otherCar);

        assertEquals(Set.of(matchingCar),
                junction.getApproachingCarsFrom(List.of(requestedPreviousNode)));
    }

    @Test
    void delegatesTrafficOperationsToResolver() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        TrafficResolver resolver = mock(TrafficResolver.class);
        Car car = mock(Car.class);
        List<Coordinate> greenDirections = List.of(new Coordinate(1, 0));

        when(resolver.canCarPass(car)).thenReturn(true);
        when(resolver.getGreenDirections()).thenReturn(greenDirections);
        node.setTrafficResolver(resolver);

        assertTrue(node.canCarPass(car));
        assertSame(greenDirections, node.getGreenDirections());

        node.updateTrafficResolver();

        verify(resolver).update();
        verify(resolver).canCarPass(car);
        verify(resolver).getGreenDirections();
    }

    @Test
    void countArrivalDoesNothingWhenNodeHasNoLights() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        JunctionNode from = new JunctionNode(new Coordinate(-1, 0));
        TrafficResolver resolver = mock(TrafficResolver.class);
        when(resolver.getDirections()).thenReturn(Map.of(0, from));
        node.setTrafficResolver(resolver);

        node.countArrival(from);

        assertEquals(Map.of(0, 0), node.getArrivals());
    }

    @Test
    void countsArrivalsByConfiguredDirectionWhenLightsAreEnabled() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        JunctionNode north = new JunctionNode(new Coordinate(0, 1));
        JunctionNode east = new JunctionNode(new Coordinate(1, 0));
        TrafficResolver resolver = mock(TrafficResolver.class);
        when(resolver.getDirections()).thenReturn(Map.of(0, north, 1, east));
        node.setTrafficResolver(resolver);
        node.setHasLights(true);

        node.countArrival(north);
        node.countArrival(north);
        node.countArrival(east);

        assertEquals(Map.of(0, 2, 1, 1), node.getArrivals());
    }

    @Test
    void getArrivalsReturnsEmptyMapWhenResolverIsMissing() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));

        assertTrue(node.getArrivals().isEmpty());
    }

    @Test
    void getThroughputReturnsNullWhenNodeDoesNotHaveLights() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));

        assertNull(node.getThroughput(List.of()));
    }

    @Test
    void getThroughputReturnsNullForUnsupportedResolverType() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));
        node.setHasLights(true);
        node.setTrafficResolver(mock(TrafficResolver.class));

        assertNull(node.getThroughput(List.of()));
    }

    @Test
    void getPassesReturnsMinusOneWhenNodeDoesNotHaveLights() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));

        assertEquals(-1, node.getPasses());
    }

    @Test
    void storesPrioritiesAndLightId() {
        JunctionNode node = new JunctionNode(new Coordinate(0, 0));

        node.setInPriority(3);
        node.setOutPriority(5);
        node.setLightId("junction-1");
        node.setHasLights(true);

        assertEquals(3, node.getInPriority());
        assertEquals(5, node.getOutPriority());
        assertEquals("junction-1", node.getLightId());
        assertTrue(node.hasLights());
    }
}
