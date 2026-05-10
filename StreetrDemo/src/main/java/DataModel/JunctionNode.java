package DataModel;


import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.*;

public class JunctionNode {
    private Coordinate coordinate;

    //only the outgoing nodes
    Set<JunctionNode> outgoingNodes = new HashSet<>();
    //all street fragments connected
    Map<JunctionNode, StreetFragment> streetsMap = new HashMap<>();
    //incoming cars
    private Set<Car> approachingCars = new HashSet<>();

    public JunctionNode(Coordinate coordinate){
        this.coordinate = coordinate;
    }

    public Coordinate getCoordinate() {
        return coordinate;
    }

    public Set<JunctionNode> getOutgoingNodes() {
        return outgoingNodes;
    }

    public void addStreet(StreetFragment streetFragment, JunctionNode node){
        streetsMap.put(node,streetFragment);
    }

    public Map<JunctionNode, StreetFragment> getStreetsMap() {
        return streetsMap;
    }

    public void addCar(Car car) {
        approachingCars.add(car);
    }

    public void removeCar(Car car) {
        approachingCars.remove(car);
    }

    public Set<Car> getApproachingCars() {
        return approachingCars;
    }

    @Override
    public boolean equals(Object o) {
        if (o == null || getClass() != o.getClass()) return false;
        JunctionNode that = (JunctionNode) o;
        return Objects.equals(coordinate, that.coordinate);
    }

    @Override
    public int hashCode() {
        return Objects.hashCode(coordinate);
    }
}
