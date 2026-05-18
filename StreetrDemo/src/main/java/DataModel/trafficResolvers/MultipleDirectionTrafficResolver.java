package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;
import SimulationBackend.Vector2d;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

public class MultipleDirectionTrafficResolver implements TrafficResolver{

    private JunctionNode node;
    private int phaseOneTime;

    private int phaseTwoTime;

    private int phase=1;

    private List<JunctionNode> phaseOnePass = new ArrayList<>();

    private List<JunctionNode> phaseTwoPass = new ArrayList<>();
    private int tick = 0;

    public MultipleDirectionTrafficResolver(JunctionNode node, int phaseOneTime, int phaseTwoTime) {
        this.node = node;
        this.phaseOneTime = phaseOneTime;
        this.phaseTwoTime = phaseTwoTime;

        List<JunctionNode> ingoingNodes = node.getIngoingNodes().stream().toList();
        JunctionNode baseIngoingNode = ingoingNodes.getFirst();
        //TODO: posortuj liste
        for(int i = 0; i< ingoingNodes.size();i++){
            if(i%2 == 0) phaseOnePass.add(ingoingNodes.get(i));
            else phaseTwoPass.add(ingoingNodes.get(i));
        }


    }

    private List<JunctionNode> getCurrentPass(){
        if(phase == 1) return phaseOnePass;
        else return phaseTwoPass;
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
                phase = 2;
            }
        } else {
            if(tick>phaseTwoTime){
                tick = 0;
                phase = 1;
            }
        }
    }
}
