package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;
import SimulationBackend.Car;
import SimulationBackend.Vector2d;
import org.locationtech.jts.geom.Coordinate;

import java.util.*;

public class DefinedDirectionsTrafficResolver implements LightsTrafficResolver{

    private Map<Integer, JunctionNode> directions = new HashMap<>();

    private JunctionNode node;

    private boolean isGroup = false;

    private List<DefinedDirectionPhaseData> phases = new ArrayList<>();

    private int phase = 0;

    private int phaseTime = 0;

    private int passGranted = 0;

    public DefinedDirectionsTrafficResolver(JunctionNode node) {
        this.node = node;
    }

    @Override
    public boolean canCarPass(Car car) {
        JunctionNode carPreviousNode = car.previousNode();
        JunctionNode carFutureNode = car.getFutureNode();
        List<JunctionNode> passNodes = getCurrentPass();

        if(!passNodes.contains(carPreviousNode)) return false;

        if(carFutureNode != null && !getCurrentTo().contains(carFutureNode)) return false;

        if (!car.isFirstToNode(node)) return false;

        Vector2d myVector = car.getIncomingVector();
        double myDist = car.getPosition().distance(new Vector2d(node.getCoordinate()));

        if (node.getApproachingCarsFrom(passNodes).size() >= 4) {
            // Sytuacja ekstremalna: puszczamy po prostu najniższe ID na skrzyżowaniu
            Car minIdCar = node.getApproachingCarsFrom(passNodes).stream()
                    .min(Comparator.comparingInt(Car::getId)).orElse(car);
            if (car == minIdCar){
                return true;
            }
        }

        for (Car other : node.getApproachingCarsFrom(passNodes)) {
            if (other == car) continue;

            if (!other.isFirstToNode(node)) continue;

            Vector2d otherVector = other.getIncomingVector();

            // iloczyn wektorowy jak większy od 0 to jest na prawo od nas
            double crossProduct = Vector2d.crossProduct(myVector,otherVector);

            if (crossProduct > 0) {
                double otherDist = other.getPosition().distance(new Vector2d(node.getCoordinate()));

                if (otherDist < 15.0) {
                    if (otherDist < myDist + 0.5) {
                        return false;
                    }

                    // Jeśli odległości są identyczne, ID decyduje
                    if (Math.abs(otherDist - myDist) < 0.5 && other.getId() < car.getId()) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    @Override
    public List<JunctionNode> getCurrentPass() {
        List<JunctionNode> passNodes = new ArrayList<>();
        for(Integer dir: phases.get(phase).pass()){
            if(dir == 0){
                return directions.values().stream().toList();
            }

            passNodes.add(directions.get(dir));
        }
        return passNodes;
    }

    private List<JunctionNode> getCurrentTo() {
        List<JunctionNode> passNodes = new ArrayList<>();
        for(Integer dir: phases.get(phase).to()){
            if(dir == 0){
                return directions.values().stream().toList();
            }

            passNodes.add(directions.get(dir));
        }

        return passNodes;
    }

    @Override
    public void update() {
        phaseTime++;
        if(phaseTime>phases.get(phase).duration()){
            phaseTime = 0;
            phase = (phase+1)% phases.size();
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        List<Coordinate> greenCoordinates = new ArrayList<>();
        for(Integer dir: phases.get(phase).pass()){
            if(dir == 0){
                return directions.values().stream().map(JunctionNode::getCoordinate).toList();
            }

            greenCoordinates.add(directions.get(dir).getCoordinate());
        }
        return greenCoordinates;
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.LIGHTS_MULTI_DIRECTION;
    }


    @Override
    public void clearPhases() {
        this.phases.clear();
    }

    @Override
    public void addPhase(LightPhase phase) {

    }

    @Override
    public boolean isGroup() {
        return this.isGroup;
    }

    @Override
    public void setGroup(boolean group) {
        this.isGroup = group;
    }

    @Override
    public void addDirection(int dirNumber, JunctionNode direction){
        directions.put(dirNumber,direction);
    }

    public void addPhase(DefinedDirectionPhaseData phaseData){
        phases.add(phaseData);
    }

    @Override
    public JunctionNode getNode() {
        return this.node;
    }

    public void defaultCycle(){
        phases.clear();
        for(int dir: directions.keySet()){
            phases.add(new DefinedDirectionPhaseData(
                    List.of(dir),
                    List.of(0),
                    20
            ));
        }
    }

    @Override
    public Map<Integer, JunctionNode> getDirections(){
        return directions;
    }

    @Override
    public int getPassGrantedAndZeroThem() {
        int passes = passGranted;
        passGranted = 0;
        return passes;
    }

    @Override
    public void grantPass(){
        passGranted++;
    }

    public void changePhaseDuration(int phaseNumber, int newDuration){
        DefinedDirectionPhaseData oldPhase = this.phases.get(phaseNumber);
        this.phases.set(phaseNumber,new DefinedDirectionPhaseData(oldPhase.pass(), oldPhase.to(), newDuration));
    }

    public List<DefinedDirectionPhaseData> getPhases(){
        return this.phases;
    }

    public void setPhases(List<DefinedDirectionPhaseData> newPhases){
        this.phases = newPhases;
    }
}
