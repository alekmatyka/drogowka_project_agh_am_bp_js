package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;
import SimulationBackend.Vector2d;
import org.locationtech.jts.geom.Coordinate;

import java.util.Comparator;
import java.util.List;

public class RightHandResolver implements TrafficResolver{
    private final JunctionNode node;

    public RightHandResolver(JunctionNode node) {
        this.node = node;
    }

    @Override
    public boolean canCarPass(Car car) {

        if (!car.isFirstToNode(node)) return false;

        // ŚWIATŁA
        // if (node.hasTrafficLights()) return node.isGreenFor(this);

        Vector2d myVector = car.getIncomingVector();
        double myDist = car.getPosition().distance(new Vector2d(node.getCoordinate()));

        if (node.getApproachingCars().size() >= 4) {
            // Sytuacja ekstremalna: puszczamy po prostu najniższe ID na skrzyżowaniu
            Car minIdCar = node.getApproachingCars().stream()
                    .min(Comparator.comparingInt(Car::getId)).orElse(car);
            if (car == minIdCar) return true;
        }

        for (Car other : node.getApproachingCars()) {
            if (other == car) continue;

            if (!other.isFirstToNode(node)) continue;

            Vector2d otherVector = other.getIncomingVector();
            double cosAngle = Vector2d.calculateCos(myVector, otherVector);
            if (cosAngle < -0.8) continue;
            // iloczyn wektorowy jak większy od 0 to jest na prawo od nas
            double crossProduct = Vector2d.crossProduct(myVector,otherVector);
//            double crossProduct = myVector.getX() * otherVector.getY() - myVector.getY() * otherVector.getX();

            if (crossProduct > 0) {
                double otherDist = other.getPosition().distance(new Vector2d(node.getCoordinate()));

                if (otherDist < 8.0) {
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
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        return List.of();
    }


    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.RIGHT_HAND;
    }
}
