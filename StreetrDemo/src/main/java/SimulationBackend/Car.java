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
    private double safeDistance = 7.5;
    private double maxSpeedMultiplier;
    private boolean moved;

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
        if (!path.isEmpty() && path.size() > 1) {
            this.position = new Vector2d(path.get(0).getCoordinate());
            path.get(nextNodeIndex).addCar(this);
            path.get(nextNodeIndex - 1).getStreetsMap().get(path.get(nextNodeIndex)).addCarToFragment(path.get(nextNodeIndex));
            initializeRoad();
        }
        this.id = id;
        this.maxSpeedMultiplier = multi;
        this.moved = false;
    }

    private void initializeRoad() {
        for (int i = 0; i < path.size() - 1; i++) {
            JunctionNode current = path.get(i);
            JunctionNode next = path.get(i + 1);
            StreetFragment fragment = current.getStreetsMap().get(next);
            usedRoads.add(fragment.getStreetProperties());
        }
    }

    public int getNextNodeIndex() {
        return nextNodeIndex;
    }

    public boolean isFirstToNode(JunctionNode node) {
        if (nextNodeIndex >= path.size() || !node.equals(path.get(nextNodeIndex))) {
            return false;
        }

        JunctionNode myPreviousNode = path.get(nextNodeIndex - 1);
        double myDist = this.position.distance(new Vector2d(node.getCoordinate()));

        //only approaching cars
        for (Car car : node.getApproachingCars()) {
            //not myself and not from other directions
            if (car == this || !car.path.get(car.getNextNodeIndex() - 1).equals(myPreviousNode))  continue;

            double otherDist = car.getPosition().distance(new Vector2d(node.getCoordinate()));
            if (otherDist < myDist - 0.5) { //TODO do przetestowania czy chcemy jakiś margines do sprawdzania czy nie
                return false;
            }

            if (Math.abs(otherDist - myDist) < 0.5 && car.getId() < this.id) {
                return false;
            }
        }
        return true;
    }


    public boolean hasRightOfWay(JunctionNode node) {

        return node.canCarPass(this);
        // jesteśmy pierwsi do węzła, to nic
//        if (!isFirstToNode(node)) return false;
//
//        // ŚWIATŁA
//        // if (node.hasTrafficLights()) return node.isGreenFor(this);
//
//        Vector2d myVector = getIncomingVector();
//        double myDist = this.position.distance(new Vector2d(node.getCoordinate()));
//
//        for (Car other : node.getApproachingCars()) {
//            if (other == this) continue;
//
//            if (!other.isFirstToNode(node)) continue;
//
//            Vector2d otherVector = other.getIncomingVector();
//
//            // iloczyn wektorowy jak większy od 0 to jest na prawo od nas
//            double crossProduct = Vector2d.crossProduct(myVector,otherVector);
////            double crossProduct = myVector.getX() * otherVector.getY() - myVector.getY() * otherVector.getX();
//
//            if (crossProduct > 0) {
//                double otherDist = other.getPosition().distance(new Vector2d(node.getCoordinate()));
//
//                if (otherDist < 15.0) {
//                    if (otherDist < myDist + 0.5) {
//                        return false;
//                    }
//
//                    // Jeśli odległości są identyczne, ID decyduje
//                    if (Math.abs(otherDist - myDist) < 0.5 && other.getId() < this.id) {
//                        return false;
//                    }
//                }
//            }
//        }
//        return true;
    }

    public Vector2d getIncomingVector() {
        JunctionNode prev = path.get(nextNodeIndex - 1);
        JunctionNode current = path.get(nextNodeIndex);
        return Vector2d.fromPoints(prev.getCoordinate(), current.getCoordinate());
    }


    public void move(double deltaTime, List<Car> allCars) {
        this.moved = true;
        if (nextNodeIndex >= path.size()) return;

        double remainingTime = deltaTime;

        while (remainingTime > 0 && nextNodeIndex < path.size()) {
            Vector2d target = new Vector2d(path.get(nextNodeIndex).getCoordinate());
            double distanceToTarget = position.distance(target);
            //TODO jak ulica nie bedzie miała maxSpeed to linka niżej się wywali ale chyba wszustkie mają
            double maxSpeedForRoad = usedRoads.get(nextNodeIndex - 1).getSpeedLimit() / 3.6;
            double myTargetSpeed = maxSpeedForRoad * this.maxSpeedMultiplier;


            // Reagowanie na bliskie samochody
//            double distanceToFront = getDistanceToCarInFront(allCars);
//            if (distanceToFront < safeDistance + 5.0) {
//                double speedFactor = Math.max(0, (distanceToFront - safeDistance) / 5.0);
//                myTargetSpeed = Math.min(myTargetSpeed, myTargetSpeed * speedFactor);
//                if (distanceToFront <= safeDistance) myTargetSpeed = 0;
//            }
            double margin = Math.min(10.0, path.get(nextNodeIndex-1).getStreetsMap().get(path.get(nextNodeIndex)).getLength()/4);
            double distanceToFront = getDistanceToCarInFront(path.get(nextNodeIndex).getApproachingCars().stream().toList());
            if (distanceToFront < safeDistance) {
                this.speed = 0;
                return;
            }
            else if (distanceToFront < safeDistance + margin) {
                double speedFactor = Math.max(0, (distanceToFront - safeDistance) / 5.0);
                myTargetSpeed = Math.min(myTargetSpeed, myTargetSpeed * speedFactor);
            }


            double stepDistance = speed * remainingTime;

            if (distanceToTarget <= stepDistance) {
                if ((nextNodeIndex + 1) < path.size()){
                    double nextFrontDist = getDistanceToNextCars(path.get(nextNodeIndex + 1).getApproachingCars().stream().toList());
                    if (nextFrontDist <= safeDistance){
                        this.speed = 0;
                        return;
                    }
                }

                double timeToReach = (speed > 0) ? distanceToTarget / speed : 0;
                remainingTime -= timeToReach;

                if (!hasRightOfWay(path.get(nextNodeIndex))) {
                    this.speed = 0;
                    position.setX(target.getX());
                    position.setY(target.getY());
                    return;
                }

                position.setX(target.getX());
                position.setY(target.getY());

                // Skręt na Nodzie
                int currentIndex = nextNodeIndex;
                nextNodeIndex++;

                path.get(currentIndex).removeCar(this); // usunięcie nadjeżdząjacego do Node
                path.get(currentIndex - 1).getStreetsMap().get(path.get(currentIndex)).removeCarFromFragment(path.get(currentIndex)); // usunięcie z danego fragmentu
                // wiem bardzo to czytelne

                if (nextNodeIndex >= path.size()) {
                    this.speed = 0;
                    return; // Koniec trasy
                }

                path.get(nextNodeIndex).addCar(this);
                path.get(currentIndex).getStreetsMap().get(path.get(nextNodeIndex)).addCarToFragment(path.get(nextNodeIndex));

                double distAfterTurn = getDistanceToCarInFront(path.get(nextNodeIndex).getApproachingCars().stream().toList());
                if (distAfterTurn <= safeDistance) {
                    this.speed = 0;
                    this.position.setX(target.getX());
                    this.position.setY(target.getY());
                    return;
                }

                // Nowa prędkość po skręcie
                Vector2d currentVec = Vector2d.fromPoints(path.get(currentIndex - 1).getCoordinate(), path.get(currentIndex).getCoordinate());
                Vector2d nextVec = Vector2d.fromPoints(path.get(currentIndex).getCoordinate(), path.get(nextNodeIndex).getCoordinate());
                double cosAngle = Vector2d.calculateCos(currentVec, nextVec);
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

                // zwalnianie do skrzyżowania bez pierwszeńśtwa
                if (distanceToTarget < 10.0 && !hasRightOfWay(path.get(nextNodeIndex))) {
                    double approachLimit = (distanceToTarget / 10.0) * (maxSpeedForRoad * 0.5);
                    myTargetSpeed = Math.min(myTargetSpeed, approachLimit);
                }
                //spowalnianie
                if (myTargetSpeed < this.speed) {
                    // samochody przed nami
                    this.speed -= (this.accelerationRate * 2) * remainingTime;
                    if (this.speed < myTargetSpeed) this.speed = myTargetSpeed;
                // przyśpieszenie
                } else if (this.speed < maxSpeedForRoad * this.maxSpeedMultiplier) {
                    this.speed += this.accelerationRate * remainingTime;
                    if (this.speed > maxSpeedForRoad * this.maxSpeedMultiplier)
                        this.speed = maxSpeedForRoad * this.maxSpeedMultiplier;
                }
                // spowolnienie np po zakręcie
                else if (this.speed > maxSpeedForRoad * this.maxSpeedMultiplier) {
                    this.speed -= (this.accelerationRate * 2) * remainingTime;
                    if (this.speed < maxSpeedForRoad * this.maxSpeedMultiplier)
                        this.speed = maxSpeedForRoad * this.maxSpeedMultiplier;
                }

                stepDistance = speed * remainingTime;
                double dx = target.getX() - position.getX();
                double dy = target.getY() - position.getY();

                if (distanceToTarget > 0) {
                    double ratio = stepDistance / distanceToTarget;
                    double newX = position.getX() + (dx * ratio);
                    double newY = position.getY() + (dy * ratio);

                    double newDistance = Math.sqrt(Math.pow(target.getX() - newX, 2) + Math.pow(target.getY() - newY, 2));

                    if (newDistance > distanceToTarget) {
                        position.setX(target.getX());
                        position.setY(target.getY());
                    } else {
                        position.setX(newX);
                        position.setY(newY);
                    }
                }
                remainingTime = 0;
            }
        }
    }

    private double getDistanceToCarInFront(List<Car> allCars) {
        double minDistance = Double.MAX_VALUE;

        for (Car other : allCars) {
            if (other == this) continue;

            // Sprawdzamy czy jedziemy po tym samym segmencie
            if (this.path.get(nextNodeIndex-1).equals(other.path.get(other.nextNodeIndex-1)) &&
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

    private double getDistanceToNextCars(List<Car> allCars) {
        double minDistance = Double.MAX_VALUE;

        for (Car other : allCars) {
            if (other == this) continue;

            // Sprawdzamy czy jedziemy po tym samym segmencie
            if (this.path.get(nextNodeIndex).equals(other.path.get(other.nextNodeIndex-1)) &&
                    this.path.get(nextNodeIndex + 1).equals(other.path.get(other.nextNodeIndex))) {

                // Sprawdzamy czy samochód przed nami jest bliżej nodea
                Vector2d target = new Vector2d(path.get(nextNodeIndex + 1).getCoordinate());
                Vector2d middleTarget = new Vector2d(path.get(nextNodeIndex).getCoordinate());
                double myDistToMiddle = this.position.distance(middleTarget);
                double myDistToTarget = middleTarget.distance(target) + myDistToMiddle;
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

    public Vector2d getPosition() {
        return position;
    }

    public boolean hasFinished() {
        return nextNodeIndex >= path.size();
    }

    public JunctionNode previousNode(){
        return path.get(nextNodeIndex-1);
    }

    public JunctionNode getNextNode() {
        return path.get(nextNodeIndex);
    }

    public boolean hasMoved(){
        return moved;
    }

    public void reset(){
        moved = false;
    }


}



