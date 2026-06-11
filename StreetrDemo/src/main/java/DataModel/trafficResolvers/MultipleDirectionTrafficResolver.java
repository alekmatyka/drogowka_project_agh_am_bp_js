package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;
import SimulationBackend.Car;
import SimulationBackend.Vector2d;
import org.locationtech.jts.geom.Coordinate;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

public class MultipleDirectionTrafficResolver implements LightsTrafficResolver{

    private JunctionNode node;
    private int phaseOneTime;

    private int phaseTwoTime;
    private int phaseOneTimeLeft;
    private int phaseTwoTimeLeft;

    private int phase=1;

    private List<JunctionNode> phaseOnePass = new ArrayList<>();

    private List<JunctionNode> phaseTwoPass = new ArrayList<>();

    private List<JunctionNode> phaseOnePassLeft = new ArrayList<>();

    private List<JunctionNode> phaseTwoPassLeft = new ArrayList<>();

    private int tick = 0;

    public MultipleDirectionTrafficResolver(JunctionNode node, int phaseOneTime, int phaseTwoTime, int phaseOneLeft, int phaseTwoLeft) {
        this.node = node;
        this.phaseOneTime = phaseOneTime;
        this.phaseTwoTime = phaseTwoTime;
        this.phaseOneTimeLeft = phaseOneLeft;
        this.phaseTwoTimeLeft = phaseTwoLeft;

        List<JunctionNode> ingoingNodes = new ArrayList<>(node.getIngoingNodes());;
        JunctionNode baseIngoingNode = ingoingNodes.removeFirst();
        phaseOnePass.add(baseIngoingNode);
        phaseOnePassLeft.add(baseIngoingNode);
        Vector2d baseVector = Vector2d.fromPoints(node.getCoordinate(),baseIngoingNode.getCoordinate());
        double[] thresholds = {-0.9, -0.7, -0.6, -0.5};
        boolean found = false;

        for (double currentThreshold : thresholds) {

            for (int i = 0; i < ingoingNodes.size(); i++) {
                JunctionNode nextNode = ingoingNodes.get(i);
                Vector2d nextVector = Vector2d.fromPoints(node.getCoordinate(), nextNode.getCoordinate());
                double cosAngle = Vector2d.calculateCos(baseVector, nextVector);

                if (cosAngle < currentThreshold) {
                    phaseOnePass.add(nextNode);
                    phaseOnePassLeft.add(nextNode);
                    ingoingNodes.remove(i);
                    found = true;
                    break;
                }
            }
            if (found) {
                break;
            }
        }
        phaseTwoPass.addAll(ingoingNodes);
        phaseTwoPassLeft.addAll(ingoingNodes);

    }

    private List<JunctionNode> getCurrentPass(){
        if(phase == 1) return phaseOnePass;
        else if(phase == 2) return phaseTwoPass;
        else if(phase == 3) return phaseOnePassLeft;
        else return phaseTwoPassLeft;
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

        if (phase == 3 || phase == 4) {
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
        if(phase == 1){
            if(tick>phaseOneTime){
                tick = 0;
                phase = 3;
            }
        } else if (phase == 2) {
            if(tick>phaseTwoTime){
                tick = 0;
                phase = 4;
            }
        } else if (phase == 3){
            if(tick>phaseOneTimeLeft){
                tick = 0;
                phase = 2;
            }
        } else if (phase == 4){
            if(tick>phaseTwoTimeLeft){
                tick = 0;
                phase = 1;
            }
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        //ciul, na razie tak będzie
        if (phase == 1) {
            return phaseOnePass.stream().map(JunctionNode::getCoordinate).toList();
        } else if (phase == 2) {
            return phaseTwoPass.stream().map(JunctionNode::getCoordinate).toList();
        } else if (phase == 3) {
            return phaseOnePassLeft.stream().map(JunctionNode::getCoordinate).toList();
        } else {
            return phaseTwoPassLeft.stream().map(JunctionNode::getCoordinate).toList();
        }
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.LIGHTS_MULTI_DIRECTION;
    }

    @Override
    public void clearPhases() {

    }

    @Override
    public void addPhase(LightPhase phase) {

    }
}
