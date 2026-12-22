package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;
import SimulationBackend.Car;
import SimulationBackend.Vector2d;
import org.locationtech.jts.geom.Coordinate;

import java.util.*;

public class GroupLightsResolver implements LightsTrafficResolver{

    private JunctionNode node;

    private boolean isGroup = false;

    private Map<Integer, PhaseData> phaseList = new HashMap<>();

    private Map<Integer, PhaseData> phasePassList = new HashMap<>();

    int currentPhaseIndex = 0;

    int currentPassPhaseIndex = 0;

    boolean isPhase = true;

    List<LightPhase> phases = new ArrayList<>();

    private int tick = 0;

    public GroupLightsResolver(JunctionNode node, List<PhaseData> lightPhases) {

        this.node = node;
        int nextPhase = 0;
        for (PhaseData phase : lightPhases) {
            phaseList.put(nextPhase, phase);
            phasePassList.put(nextPhase, new PhaseData(phase.nodes(), 5));
            phases.add(new LightPhase(phase.time() + 5, nextPhase));
            nextPhase += 1;
        }
    }

    public List<JunctionNode> getCurrentPass(){
            if (isPhase){
                return phaseList.get(currentPhaseIndex).nodes();
            } else {
                return phasePassList.get(currentPassPhaseIndex).nodes();
        }
    }


    @Override
    public boolean canCarPass(Car car) {

        JunctionNode carPreviousNode = car.previousNode();
        List<JunctionNode> passNodes = getCurrentPass();
        if(!passNodes.contains(carPreviousNode)) return false;

        if (!car.isFirstToNode(node)) return false;

        Vector2d myVector = car.getIncomingVector();
        double myDist = car.getPosition().distance(new Vector2d(node.getCoordinate()));

        if (node.getApproachingCarsFrom(passNodes).size() >= 4) {
            // Sytuacja ekstremalna: puszczamy po prostu najniższe ID na skrzyżowaniu
            Car minIdCar = node.getApproachingCarsFrom(passNodes).stream()
                    .min(Comparator.comparingInt(Car::getId)).orElse(car);
            if (car == minIdCar) return true;
        }

        Vector2d exitVector = Vector2d.fromPoints(node.getCoordinate(), car.getNextNode().getCoordinate());
        double turnCrossProduct = Vector2d.crossProduct(myVector, exitVector);
        boolean isTurningLeft = turnCrossProduct < -0.1;

        if (!isPhase) {
            if (!isTurningLeft) return false;
            for (Car other : node.getApproachingCarsFrom(passNodes)) {
                if (other == car) continue;
                if (!other.isFirstToNode(node)) continue;

                double otherDist = other.getPosition().distance(new Vector2d(node.getCoordinate()));

                if (otherDist < 15.0) {
                    if (otherDist < myDist + 0.5) {
                        return false;
                    }

                    if (Math.abs(otherDist - myDist) < 0.5 && other.getId() < car.getId()) {
                        return false;
                    }
                }
            }
            return true;
        }

        for (Car other : node.getApproachingCarsFrom(passNodes)) {
            if (other == car) continue;

            if (!other.isFirstToNode(node)) continue;

            Vector2d otherVector = other.getIncomingVector();

            // iloczyn wektorowy jak większy od 0 to jest na prawo od nas
            double crossProduct = Vector2d.crossProduct(myVector,otherVector);
//            double crossProduct = myVector.getX() * otherVector.getY() - myVector.getY() * otherVector.getX();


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
    public void update() {
        tick++;
        if (isPhase) {
            if (tick >= phaseList.get(currentPhaseIndex).time()) {
                tick = 0;
                isPhase = false;
                currentPhaseIndex = (currentPhaseIndex + 1) % phaseList.size();
            }
        } else {
            if (tick >= phasePassList.get(currentPassPhaseIndex).time()) {
                tick = 0;
                isPhase = true;
                currentPassPhaseIndex = (currentPassPhaseIndex + 1) % phasePassList.size();
            }
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        if (isPhase){
            return phaseList.get(currentPhaseIndex).nodes().stream().map(JunctionNode::getCoordinate).toList();
        } else {
            return phasePassList.get(currentPassPhaseIndex).nodes().stream().map(JunctionNode::getCoordinate).toList();
        }
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.GROUP;
    }

    @Override
    public void clearPhases() {
        this.phaseList.clear();
        this.phasePassList.clear();
        this.phases.clear();
    }

    @Override
    public void addPhase(LightPhase phase) {
        this.phases.add(phase);
        this.phaseList.put(phaseList.size(), new PhaseData(phase.getAllowedNodes(), phase.getDuration()));
        this.phasePassList.put(phasePassList.size(), new PhaseData(phase.getAllowedNodes(), 5));

    }

    public void setGroup(boolean group) {
        isGroup = group;
    }

    @Override
    public boolean isGroup() {
        return isGroup;
    }

    @Override
    public JunctionNode getNode() {
        return this.node;
    }
}
