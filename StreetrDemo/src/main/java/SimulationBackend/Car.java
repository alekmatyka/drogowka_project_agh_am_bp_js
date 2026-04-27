package SimulationBackend;

import DataModel.JunctionNode;
import DataModel.StreetFragment;
import DataModel.StreetProperties;

import java.util.ArrayList;
import java.util.List;

public class Car {
    private double speed;
    private int nextNodeIndex;
    private Vector2d position;
    private ArrayList<JunctionNode> path;
    private int accelerationRate;
    private ArrayList<StreetProperties> usedRoads;
    private double length = 4.5;
    private double safeDistance = 2.0;
    private double maxSpeedMultiplier;

    public double getSpeed() {
        return speed;
    }

    public int getId() {
        return id;
    }

    private int id;

    //TODO  1. logika pierwszeństwa prawej ręki i świateł
    //TODO  2. logika zmian pasów

    public Car(double speedKmH, ArrayList<JunctionNode> path, int accelerationRate, int id, double multi) {
        this.speed = speedKmH / 3.6; // Zamiana km/h na m/s
        this.path = path;
        this.nextNodeIndex = 1;
        this.accelerationRate = accelerationRate; // m/s
        this.usedRoads = new ArrayList<StreetProperties>();
        if (!path.isEmpty()) {
            this.position = new Vector2d(path.get(0).getCoordinate());
            initializeRoad();
        }
        this.id = id;
        this.maxSpeedMultiplier = multi;
    }

    private void initializeRoad() {
        for (int i = 0; i < path.size() - 1; i++) {
            JunctionNode current = path.get(i);
            JunctionNode next = path.get(i + 1);
            StreetFragment fragment = current.getStreetsMap().get(next);
            usedRoads.add(fragment.getStreetProperties());
        }
    }

    public void move(double deltaTime, List<Car> allCars) {
        if (nextNodeIndex >= path.size()) return;

        double remainingTime = deltaTime;

        while (remainingTime > 0 && nextNodeIndex < path.size()) {
            Vector2d target = new Vector2d(path.get(nextNodeIndex).getCoordinate());
            double distanceToTarget = position.distance(target);
            //TODO jak ulica nie bedzie miała maxSpeed to linka niżej się wywali ale chyba wszustkie mają
            double maxSpeedForRoad = usedRoads.get(nextNodeIndex - 1).getSpeedLimit() / 3.6;
            double distanceToFront = getDistanceToCarInFront(allCars);

            // Reagowanie na bliskie samochody
            if (distanceToFront < safeDistance + 5.0) { // Zaczynamy reagować na 5m
                if (distanceToFront <= safeDistance) {
                    this.speed = 0; // hamowanie bo się rozwalisz
                } else {
                    // Zwalnianie do auta przed nami
                    double speedFactor = Math.min(1.0, (distanceToFront - safeDistance) / 5.0);
                    maxSpeedForRoad = maxSpeedForRoad * speedFactor;
                }
            }


            double stepDistance = speed * remainingTime;

            if (distanceToTarget <= stepDistance) {
                double timeToReach = (speed > 0) ? distanceToTarget / speed : 0;
                remainingTime -= timeToReach;

                position.setX(target.getX());
                position.setY(target.getY());

                // Skręt na Nodzie
                int currentIndex = nextNodeIndex;
                nextNodeIndex++;

                if (nextNodeIndex >= path.size()) {
                    this.speed = 0;
                    return; // Koniec trasy
                }

                // Nowa prędkość po skręcie
                Vector2d currentVec = Vector2d.fromPoints(path.get(currentIndex - 1).getCoordinate(), path.get(currentIndex).getCoordinate());
                Vector2d nextVec = Vector2d.fromPoints(path.get(currentIndex).getCoordinate(), path.get(nextNodeIndex).getCoordinate());
                double cosAngle = calculateCos(currentVec, nextVec);
                double turnFactor;
                double threshold = 0.96; //około stopni kąt skrętu traktujemy jako "prostą" drogę na nodzie
                if (cosAngle > threshold) {
                    turnFactor = 1.0;
                } else {
                    turnFactor = Math.max(0.2, cosAngle);
                }
                this.speed = this.speed * turnFactor;

                // while ciągnie ruch do następnego węzła po przejechaniu przez węzeł
            } else {

                if (this.speed < maxSpeedForRoad * this.maxSpeedMultiplier) {
                    this.speed += this.accelerationRate * remainingTime;
                    if (this.speed > maxSpeedForRoad * this.maxSpeedMultiplier) this.speed = maxSpeedForRoad * this.maxSpeedMultiplier;
                } else if (this.speed > maxSpeedForRoad * this.maxSpeedMultiplier) {
                    // Hamowanie silniejsze niż przyspieszanie dla bezpieczeństwa
                    this.speed -= (this.accelerationRate * 2) * remainingTime;
                    if (this.speed < maxSpeedForRoad *this.maxSpeedMultiplier) this.speed = maxSpeedForRoad * this.maxSpeedMultiplier;
                }

                stepDistance = speed * remainingTime;
                double dx = target.getX() - position.getX();
                double dy = target.getY() - position.getY();
                double ratio = (stepDistance) / distanceToTarget;
                position.setX(position.getX() + (dx * ratio));
                position.setY(position.getY() + (dy * ratio));
                remainingTime = 0;
            }
        }
    }

    private double getDistanceToCarInFront(List<Car> allCars) {
        double minDistance = Double.MAX_VALUE;

        for (Car other : allCars) {
            if (other == this) continue;

            // Sprawdzamy czy jedziemy po tym samym segmencie
            if (this.nextNodeIndex == other.nextNodeIndex &&
                    this.path.get(nextNodeIndex).equals(other.path.get(other.nextNodeIndex))) {

                // Sprawdzamy czy samochód przed nami jest bliżej nodea
                Vector2d target = new Vector2d(path.get(nextNodeIndex).getCoordinate());
                double myDistToTarget = this.position.distance(target);
                double otherDistToTarget = other.position.distance(target);

                if (otherDistToTarget < myDistToTarget) {
                    // Odległość między środkami minus połowy długości aut
                    double gap = (myDistToTarget - otherDistToTarget) - (this.length / 2 + other.length / 2);
                    if (gap < minDistance) minDistance = gap;
                }
            }
        }
        return minDistance;
    }

    private double calculateCos(Vector2d v1, Vector2d v2) {
        double dotProduct = (v1.getX() * v2.getX()) + (v1.getY() * v2.getY());
        double mag1 = Math.sqrt(v1.getX() * v1.getX() + v1.getY() * v1.getY());
        double mag2 = Math.sqrt(v2.getX() * v2.getX() + v2.getY() * v2.getY());
        if (mag1 * mag2 == 0) return 1.0;
        return dotProduct / (mag1 * mag2);
    }

    public Vector2d getPosition() {
        return position;
    }

    public boolean hasFinished() {
        return nextNodeIndex >= path.size();
    }
}



