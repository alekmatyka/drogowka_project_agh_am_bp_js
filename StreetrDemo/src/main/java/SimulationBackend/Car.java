package SimulationBackend;

import DataModel.JunctionNode;
import DataModel.NextLights;
import DataModel.StreetFragment;
import DataModel.StreetProperties;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class Car {
    private double speed;
    private int nextNodeIndex;
    private Vector2d position;
    private ArrayList<JunctionNode> path;
    private int accelerationRate;
    private ArrayList<StreetProperties> usedRoads;
    protected double length = 4.5;
    protected double safeDistance = 7.5;
    private double maxSpeedMultiplier;
    private boolean moved;
    private int id;
    private JunctionNode passingLights;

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

    public double getSpeed() {
        return speed;
    }

    public int getId() {
        return id;
    }

    public ArrayList<JunctionNode> getPath() {
        return path;
    }

    public ArrayList<JunctionNode> getPreviousPath() {
        return new ArrayList<>(path.subList(0, nextNodeIndex));
    }

    public ArrayList<JunctionNode> getFurtherPath(){
        return new ArrayList<>(path.subList(nextNodeIndex, path.size()));
    }

    public void setPath(ArrayList<JunctionNode> path) {
        this.path = path;
        this.usedRoads.clear();

        for (int i = 0; i < this.path.size() - 1; i++) {
            JunctionNode current = this.path.get(i);
            JunctionNode next = this.path.get(i + 1);

            StreetFragment fragment = current.getStreetsMap().get(next);
            this.usedRoads.add(fragment.getStreetProperties());
        }
    }

    private NextLights distanceToNextLights(){
        List<JunctionNode> path = getFurtherPath();
        double distance = position.distance(new Vector2d(path.getFirst().getCoordinate()));
        if (path.getFirst().hasLights()){
            return new NextLights(distance, getPreviousPath().getLast() ,path.getFirst());
        }
        JunctionNode firstNode = null;
        JunctionNode secondNode;
        for(JunctionNode node: path){
            if(firstNode == null){
                firstNode = node;
                continue;
            }
            secondNode = firstNode;
            firstNode = node;
            distance += new Vector2d(firstNode.getCoordinate()).distance(new Vector2d(secondNode.getCoordinate()));
            if(node.hasLights()){
                return new NextLights(distance, secondNode, node);
            }
        }
        return null;
    }

    //TODO  2. logika zmian pasów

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
        return node == passingLights || node.canCarPass(this);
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
            NextLights distanceToNextLights = distanceToNextLights();

            double stopLineSpeed = Double.MAX_VALUE;
            if (distanceToNextLights != null) {
                double toStopLine = distanceToNextLights.distance() - 5.0;
                if (toStopLine < -0.1) {
                    passingLights = distanceToNextLights.lights();
                } else if (!distanceToNextLights.lights().getTrafficResolver().getCurrentPass()
                        .contains(distanceToNextLights.previous())) {
                    if (toStopLine <= 0.1) {
                        this.speed = 0;
                        return;
                    }
                    stopLineSpeed = toStopLine / remainingTime;
                }
            }

            double margin = Math.max(20.0, this.position.distance(new Vector2d(path.get(nextNodeIndex).getCoordinate())));
            double distanceToFront = getSafeDistanceToNextCarOnPath(allCars);
            if (distanceToFront < safeDistance) {
                this.speed = 0;
                return;
            }
            else if (distanceToFront < safeDistance + margin) {
                double speedFactor = Math.max(0, (distanceToFront - safeDistance) / margin);
                myTargetSpeed = Math.min(myTargetSpeed, myTargetSpeed * speedFactor);
            }



            this.speed = Math.min(this.speed, stopLineSpeed);
            double stepDistance = speed * remainingTime;

            if (distanceToTarget <= stepDistance) {
                if ((nextNodeIndex + 1) < path.size()){
                    double nextFrontDist = getSafeDistanceToNextCarOnPath(allCars);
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
                path.get(nextNodeIndex).getTrafficResolver().grantPass();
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

                double distAfterTurn = getSafeDistanceToNextCarOnPath(allCars);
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

                this.speed = Math.min(this.speed, stopLineSpeed);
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


    private List<JunctionNode> currentSegment(){
        ArrayList<JunctionNode> segment = new ArrayList<>();
        segment.add(path.get(nextNodeIndex-1));
        segment.add(path.get(nextNodeIndex));
        return segment;
    }

    private double go(Car other) {
        if (this.nextNodeIndex >= path.size() || other.nextNodeIndex >= other.path.size()) {
            return Double.MAX_VALUE;
        }

        JunctionNode myPrev = path.get(nextNodeIndex - 1);
        JunctionNode myNext = path.get(nextNodeIndex);

        JunctionNode otherPrev = other.path.get(other.nextNodeIndex - 1);
        JunctionNode otherNext = other.path.get(other.nextNodeIndex);

        // SYTUACJA 1: Jesteśmy na tym samym dokładnie segmencie drogi
        if (myPrev.equals(otherPrev) && myNext.equals(otherNext)) {
            double myDistToFinish = this.position.distance(new Vector2d(myNext.getCoordinate()));
            double otherDistToFinish = other.position.distance(new Vector2d(myNext.getCoordinate()));

            // Jeśli auto przed nami jest bliżej skrzyżowania niż my
            if (otherDistToFinish < myDistToFinish) {
                double distBetweenCenters = myDistToFinish - otherDistToFinish;
                double bumperToBumper = distBetweenCenters - (this.length / 2.0 + other.length / 2.0);
                return Math.max(0, bumperToBumper);
            }
            return Double.MAX_VALUE;
        }

        // SYTUACJA 2: Auto przed nami jest na jednym z KOLEJNYCH segmentów NASZEJ trasy
        double distanceAlongMyPath = this.position.distance(new Vector2d(myNext.getCoordinate()));

        for (int i = nextNodeIndex; i < path.size() - 1; i++) {
            JunctionNode segmentStart = path.get(i);
            JunctionNode segmentEnd = path.get(i + 1);

            // Czy to jest segment, na którym aktualnie znajduje się drugie auto
            if (segmentStart.equals(otherPrev) && segmentEnd.equals(otherNext)) {
                // Dystans od początku tego segmentu do drugiego samochodu
                double distFromSegmentStartToOther = other.position.distance(new Vector2d(segmentStart.getCoordinate()));

                // Całkowity dystans między przodem mojego a tyłem tamtego auta
                double totalDist = distanceAlongMyPath + distFromSegmentStartToOther - (this.length / 2.0 + other.length / 2.0);
                return Math.max(0, totalDist);
            }

            // Dodaj pełną długość segmentu do dystansu, jeśli jedziemy dalej
            distanceAlongMyPath += segmentStart.getCoordinate().distance(segmentEnd.getCoordinate());
        }

        return Double.MAX_VALUE;
    }

    private double getSafeDistanceToNextCarOnPath(List<Car> allCars) {
        double minDistance = Double.MAX_VALUE;

        for (Car other : allCars) {
            if (other == this) continue;

            double distanceToCar = this.go(other);
            minDistance = Math.min(minDistance, distanceToCar);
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

    public JunctionNode getFutureNode(){
        if(nextNodeIndex + 1 >= path.size()){
            return null;
        }
        return path.get(nextNodeIndex+1);
    }


    public boolean hasMoved(){
        return moved;
    }

    public void reset(){
        moved = false;
    }

    public double getLength() {
        return length;
    }

    public JunctionNode isWaitingFor(JunctionNode node, List<Car> allCars){
        if(speed > 10.0) return null; // na nic nie czeka bo jedzie
        List<JunctionNode> next = this.getFurtherPath();
        JunctionNode previous = this.previousNode();

        if(next.getFirst().equals(node)){ //pierwszy node na trasie to odpowiednie światła
            return previous;
        }

        int nodeIdx;
        if(!next.contains(node)){ //nie ma tych świateł na drodze (mogą wciąż one blokować, ale nie mamy chyba
            //jak tego sprawdzić
            return null;
        } else {
            nodeIdx = next.indexOf(node);
        }

        List<JunctionNode> toNext = next.subList(0, nodeIdx + 1);

        JunctionNode node1 = previous;
        if (next.size() < 2) return null;
        for(int i = 0; i < next.size(); i++){
            node1 = next.get(i);
            if(node1.equals(node)){
                break;
            } else if(node1.hasLights()) { // są światła przed sprawdzanymi światłami
                return null;
            }
        }
        List<Car> carsToCheck = new ArrayList<>(allCars);
        for(int i = 0; i < toNext.size(); i++){
            List<JunctionNode> toCheck =  toNext.subList(toNext.size() - i, toNext.size());
            Set<Car> toRemove = new HashSet<>();
            for(Car car: carsToCheck) {
                if (car.equals(this)) continue;
                List<JunctionNode> otherPath = car.getFurtherPath();
                if (otherPath.contains(previous) || !new HashSet<>(otherPath).containsAll(toCheck)) {
                    toRemove.add(car);
                    continue;
                }
                if(car.speed > 10) return null;
            }
            carsToCheck.removeAll(toRemove);
        }

        return node1;
    }

}






