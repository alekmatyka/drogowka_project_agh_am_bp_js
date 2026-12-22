package DataModel;


import DataModel.trafficResolvers.DefinedDirectionsTrafficResolver;
import DataModel.trafficResolvers.DefinedSingleDirectionTrafficResolver;
import DataModel.trafficResolvers.TrafficResolver;
import SimulationBackend.Car;
import jakarta.persistence.Tuple;
import org.locationtech.jts.geom.Coordinate;

import java.util.*;
import java.util.stream.Collectors;

public class JunctionNode {
    private Coordinate coordinate;
    private int outPriority = 0;
    private int inPriority = 0;

    //only the outgoing nodes
    Set<JunctionNode> outgoingNodes = new HashSet<>();
    //only ingoing nodes
    Set<JunctionNode> ingoingNodes = new HashSet<>();
    //all street fragments connected
    Map<JunctionNode, StreetFragment> streetsMap = new HashMap<>();
    //incoming cars
    private Set<Car> approachingCars = new HashSet<>();

    private TrafficResolver trafficResolver;

    private boolean simplePassThrough;

    private boolean hasLights = false;

    private String lightId;

    private final Map<JunctionNode, Integer> arrivals = new HashMap<>();

    public boolean hasLights() {
        return hasLights;
    }

    public void setHasLights(boolean hasLights) {
        this.hasLights = hasLights;
    }

    public void setSimplePassThrough(boolean simplePassThrough) {
        this.simplePassThrough = simplePassThrough;
    }

    public void setTrafficResolver(TrafficResolver trafficResolver) {
        this.trafficResolver = trafficResolver;
    }

    public JunctionNode(Coordinate coordinate){
        this.coordinate = coordinate;
    }

    public Coordinate getCoordinate() {
        return coordinate;
    }

    public Set<JunctionNode> getOutgoingNodes() {
        return outgoingNodes;
    }

    public Set<JunctionNode> getIngoingNodes() {
        return ingoingNodes;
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

    public void addIngoingNode(JunctionNode node){
        ingoingNodes.add(node);
    }

    public Set<Car> getApproachingCars() {
        return approachingCars;
    }

    public Set<Car> getApproachingCarsFrom(List<JunctionNode> nodes){
        return approachingCars.stream().filter(car -> nodes.contains(car.previousNode())).collect(Collectors.toSet());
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

    public TrafficResolver getTrafficResolver() {
        return trafficResolver;
    }

    public boolean canCarPass(Car car){
        return this.trafficResolver.canCarPass(car);
    }


    public void updateTrafficResolver(){
        this.trafficResolver.update();
    }

    public List<Coordinate> getGreenDirections() { return this.trafficResolver.getGreenDirections();}

    public void setInPriority(int inPriority) {
        this.inPriority = inPriority;
    }

    public void setOutPriority(int outPriority) {
        this.outPriority = outPriority;
    }

    public int getInPriority() {
        return inPriority;
    }

    public int getOutPriority() {
        return outPriority;
    }
    public void removeIngoingNode(JunctionNode node){
        ingoingNodes.remove(node);
    }

    public void removeOutgoingNode(JunctionNode node){
        outgoingNodes.remove(node);
    }

    public Map<Integer, Integer> getThroughput(List<Car> cars){
        if(!hasLights || (!(trafficResolver instanceof DefinedDirectionsTrafficResolver)
                && !(trafficResolver instanceof DefinedSingleDirectionTrafficResolver))) return null;

        Map<Integer, JunctionNode> directions = trafficResolver.getDirections();
        Map<Integer, Integer> throughput = new HashMap<>();
        for(Car car: cars){
            JunctionNode node = car.isWaitingFor(this, cars);
            if(node == null) continue;
            for (Map.Entry<Integer, JunctionNode> entry : directions.entrySet()) {
                if (entry.getValue().equals(node)) {
                    throughput.merge(entry.getKey(), 1, Integer::sum);
                    break;
                }
            }
        }
        return throughput;
    }

    public String getLightId() {
        return lightId;
    }

    public void setLightId(String lightId) {
        this.lightId = lightId;
    }

    public void countArrival(JunctionNode from) {
        if (hasLights) arrivals.merge(from, 1, Integer::sum);
    }

    public Map<Integer, Integer> getArrivals() {
        Map<Integer, Integer> byDirection = new HashMap<>();
        if (trafficResolver == null) return byDirection;
        for (Map.Entry<Integer, JunctionNode> entry : trafficResolver.getDirections().entrySet()) {
            byDirection.put(entry.getKey(), arrivals.getOrDefault(entry.getValue(), 0));
        }
        return byDirection;
    }

    public int getPasses(){
        if(!hasLights || (!(trafficResolver instanceof DefinedDirectionsTrafficResolver)
                && !(trafficResolver instanceof DefinedSingleDirectionTrafficResolver))) return -1;
        return trafficResolver.getPassGrantedAndZeroThem();
    }

}
