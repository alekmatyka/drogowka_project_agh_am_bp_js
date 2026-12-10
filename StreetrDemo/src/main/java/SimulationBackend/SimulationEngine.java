package SimulationBackend;

import DataModel.CarPosition;
import DataModel.JunctionNode;
import DataModel.LightArrivals;
import DataModel.StreetModel;
import DataModel.TrafficLightState;
import Events.Event;
import Events.RoadCloseEvent;
import SimulationBackend.cars.SmallTruck;
import SimulationBackend.cars.Tank;
import SimulationBackend.cars.Taxi;
import SimulationBackend.cars.Truck;
import org.geotools.api.referencing.FactoryException;
import org.geotools.api.referencing.crs.CoordinateReferenceSystem;
import org.geotools.api.referencing.operation.MathTransform;
import org.geotools.api.referencing.operation.TransformException;
import org.geotools.geometry.jts.JTS;
import org.geotools.referencing.CRS;
import org.locationtech.jts.geom.Coordinate;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

public class SimulationEngine {
    List<JunctionNode> nodes;
    double spawnRate;
    List<JunctionNode> entryNodes;
    PathCalculation pathCalculator;
    List<Car> cars;
    double deltaTime;
    private double spawnAccumulator = 0.0;
    private int carTotalIndex;
    private UUID uuid;
    MathTransform transform;
    private Random random;
    private int outPrioritySum = 0;
    private int inPrioritySum = 0;
    private double averageVelocity = 0;
    private List<Event> eventList;
    private int throughputTime = 60;
    private final List<JunctionNode> lightNodes;
    private int time = 0;
    Map<JunctionNode, Map<Integer, Integer>> throughputMap = null;
    Map<JunctionNode,Integer> passesMap = null;

    private final static int maxCars = 1500;

    public SimulationEngine(UUID uuid, StreetModel model, double rate, int initialCars, double simulationTick) throws FactoryException {
        this.nodes = model.getNodes();
        random = new Random(12345);
        this.lightNodes = nodes.stream().filter(JunctionNode::hasLights).toList();
        this.spawnRate = rate;
        this.deltaTime = simulationTick;
        List<JunctionNode> defEntryNodes = EntryNodeCalculator.CalculateEntryNodes(nodes);
        List<JunctionNode> customEntryNodes = EntryNodeCalculator.CalculateCustom(model.getCustomEntryNodes());
        Set<org.locationtech.jts.geom.Coordinate> customCoordinates = customEntryNodes.stream()
                .map(JunctionNode::getCoordinate)
                .collect(Collectors.toSet());
        for (JunctionNode defNode : defEntryNodes) {
            if (!customCoordinates.contains(defNode.getCoordinate())) {
                customEntryNodes.add(defNode);
            }
        }
        Collections.shuffle(customEntryNodes);
        this.entryNodes = customEntryNodes;
        this.pathCalculator = new PathCalculation(nodes, 0.5, random);
        this.uuid = uuid;
        for (JunctionNode node: this.entryNodes){
            this.inPrioritySum += node.getInPriority();
            this.outPrioritySum += node.getOutPriority();
        }
        this.cars = new ArrayList<>();
        spawnInitials(initialCars, nodes, this.pathCalculator);
        this.eventList = model.getEvents();

        CoordinateReferenceSystem targetCRS  = CRS.decode("EPSG:4326",true);
        CoordinateReferenceSystem sourceCRS  = CRS.decode("EPSG:2178",true);
        transform = CRS.findMathTransform(sourceCRS, targetCRS);
    }


    private double setSpeedMultiplier(){
        int multi = this.random.nextInt(100);
        if (multi <= 1) return 1.2;
        else if (multi <= 10) return 0.9;
        else if (multi >= 98) return 1.5;
        else return 1.0;
    }

    private boolean checkSpaceForSpawn(Car car){
        double carRadius = car.length + 1.0;
        JunctionNode node = car.getPath().getFirst();
        JunctionNode nextNode = car.getPath().get(1);
        for(Car carPrim: cars){
            if (car.getPosition().distance(carPrim.getPosition()) < carRadius + carPrim.length){
                    return false;
            }
        }
        return true;
    }

    private void spawnInitials(int number, List<JunctionNode> nodes, PathCalculation pathCalculator) {
//        ArrayList<Car> initialCars = new ArrayList<>();
        List<JunctionNode> spawnNodes = new ArrayList<>(entryNodes);
        if (nodes.isEmpty()) return;
        while (cars.size()<number) {
            int startWeight = this.random.nextInt(outPrioritySum);
            int endWeight = this.random.nextInt(inPrioritySum);
            int s = 0;
            int e = 0;
            boolean stopS = false;
            boolean stopE = false;
            JunctionNode start = null;
            JunctionNode end = null;
            if (spawnNodes.size() < 2){
                return;
            }
            for(JunctionNode node: spawnNodes){
                s += node.getOutPriority();
                e += node.getInPriority();
                if (!stopS && s >= startWeight){
                    stopS = true;
                    start = node;
                }
                if (!stopE && e >= endWeight){
                    stopE = true;
                    end = node;
                }
                if (stopS && stopE) break;

            }
            if(start == null || end == null) continue;

//            JunctionNode start = nodes.get(this.random.nextInt(nodes.size()));
//            JunctionNode end = nodes.get(this.random.nextInt(nodes.size()));
            if (start.equals(end)) {
//                i--;
                continue;
            }
            ArrayList<JunctionNode> route = pathCalculator.CalculatePath(start, end);
            if (route.size() > 1) {
                int acc = this.random.nextInt(5) + 1; //przyśpieszenie
                addCar(route, acc);
                spawnNodes.remove(start);
            } else {
//                i--;
            }
        }
//        return initialCars;
    }

    public void updateSimulation() {
        spawnAccumulator += this.deltaTime;
        time += 1;
        if(time != 0 && time%throughputTime == 0){
            Map<JunctionNode, Map<Integer, Integer>> throughput = new HashMap<>();
            Map<JunctionNode,Integer> passes = new HashMap<>();
            for(JunctionNode node: nodes){
                Map<Integer, Integer> nodeThroughput = node.getThroughput(cars);
                int pass = node.getPasses();
                if (pass != -1){
                    passes.put(node, pass);
                }
                if(nodeThroughput == null){
                    continue;
                }
                throughput.put(node, nodeThroughput);
            }
            throughputMap = throughput;
            passesMap = passes;

        }
        if (spawnAccumulator >= spawnRate) {
            for(int i = 0; i <= (int)(spawnAccumulator/spawnRate) && cars.size()<=maxCars; i++) {
                spawnNewVehicle();
            }
//            spawnAccumulator %= spawnRate;
            spawnAccumulator = 0;
        }

        for(JunctionNode node: nodes){
            if(node.hasLights()) node.updateTrafficResolver();
        }
        averageVelocity = 0;
        for (int i = cars.size() - 1; i >= 0; i--) {
            Car car = cars.get(i);
            car.move(this.deltaTime, this.cars);

            if (car.hasFinished()) {
                cars.remove(i);
            } else {
                averageVelocity += car.getSpeed();
            }
        }
        averageVelocity = averageVelocity / cars.size();

        for (Car car: cars){
            car.reset();
        }
        for (Event event: eventList){
            if (event.getAppearanceTime() == time){
                playEvent(event);
            }
        }
    }


    private void spawnNewVehicle() {
        ArrayList<JunctionNode> route = drawRoute();
        if (route != null && route.size() > 1) {
            int randomAcc = random.nextInt(5) + 1;
            addCar(route, randomAcc);
        }
    }

    public List<LightArrivals> sampleArrivals(int at, int ticks) {
        for (Event event : eventList) {
            if (event.getAppearanceTime() <= at) playEvent(event);
        }
        double accumulator = 0;
        for (int i = 0; i < ticks; i++) {
            accumulator += deltaTime;
            if (accumulator >= spawnRate) {
                for (int j = 0; j <= (int) (accumulator / spawnRate); j++) {
                    ArrayList<JunctionNode> route = drawRoute();
                    if (route != null && route.size() > 1) countArrivals(route);
                }
                accumulator = 0;
            }
        }
        return getLightArrivals();
    }

    private ArrayList<JunctionNode> drawRoute() {
        if (entryNodes.isEmpty() || nodes.isEmpty()) return null;
        int startWeight = this.random.nextInt(outPrioritySum);
        int endWeight = this.random.nextInt(inPrioritySum);
        int s = 0;
        int e = 0;
        boolean stopS = false;
        boolean stopE = false;
        JunctionNode start = null;
        JunctionNode end = null;
        for(JunctionNode node: entryNodes){
            s += node.getOutPriority();
            e += node.getInPriority();
            if (!stopS && s >= startWeight){
                stopS = true;
                start = node;
            }
            if (!stopE && e >= endWeight){
                stopE = true;
                end = node;
            }
            if (stopS && stopE) break;

        }
        if(start == null || end == null) return null;


        if (start.equals(end)) return null;
        return pathCalculator.CalculatePath(start, end);
    }

    public void run(int Ticks) {
        for(int i = 0; i<Ticks; i++) {
            updateSimulation();
        }
    }

    public List<Car> getCars() {
        return cars;
    }

    public List<CarPosition> getSnapshot(int Ticks){
        List<CarPosition> carPositions = new ArrayList<>();
        for(Car car:cars){

            Coordinate coordinate = new Coordinate(car.getPosition().getX(),car.getPosition().getY());
            try {
                coordinate = JTS.transform(coordinate,null,this.transform);
            } catch (TransformException e) {
                throw new RuntimeException(e);
            }
            CarPosition carPosition = new CarPosition(
                    this.uuid,
                    car.getId(),
                    Instant.ofEpochSecond(Ticks),
                    coordinate.getX(),
                    coordinate.getY(),
                    car.getSpeed(),
                    car.getLength()
            );

            carPositions.add(carPosition);
        }

        return carPositions;
    }


    public List<TrafficLightState> getLightsSnapshot(int Ticks){
        List<TrafficLightState> trafficLightStates = new ArrayList<>();
        this.nodes.stream().filter(JunctionNode::hasLights).forEach(
                trafficLight -> {
                    try {
                        Coordinate nodeGpsCoordinate = JTS.transform(trafficLight.getCoordinate(), null, this.transform);

                        //pobieramy dane o tym, gdzie świeci zielone
                        List<Coordinate> greenDirectioncoordinates = trafficLight.getGreenDirections();
                        List<Double> greenX = new ArrayList<>();
                        List<Double> greenY = new ArrayList<>();

                        for (Coordinate coordinate : greenDirectioncoordinates) {
                            Coordinate gpsCoordinate = JTS.transform(coordinate, null, this.transform);
                            greenX.add(gpsCoordinate.getX());
                            greenY.add(gpsCoordinate.getY());
                        }


                        trafficLightStates.add(
                                new TrafficLightState(
                                        this.uuid,
                                        Instant.ofEpochSecond(Ticks),
                                        nodeGpsCoordinate.getX(),
                                        nodeGpsCoordinate.getY(),
                                        greenX,
                                        greenY
                                        )
                        );

                    }catch (TransformException e) {
                        throw new RuntimeException(e);
                    }
                }
        );


        return trafficLightStates;
    }

    public UUID getUuid() {
        return uuid;
    }

    public List<LightArrivals> getLightArrivals() {
        List<LightArrivals> result = new ArrayList<>();
        for (JunctionNode node : lightNodes) {
            if (node.getLightId() != null) {
                result.add(new LightArrivals(node.getLightId(), node.getArrivals()));
            }
        }
        return result;
    }

    public double getAverageVelocity(){
        return averageVelocity;
    }

    private void addCar(ArrayList<JunctionNode> route, int acceleration){
        Car car;
        int multi = this.random.nextInt(1000);
//        if (multi <= 1) car = new Tank(30, route, acceleration, carTotalIndex, setSpeedMultiplier());
//        else if (multi <= 10) car = new Truck(30, route, acceleration, carTotalIndex);
//        else if (multi <= 20) car = new SmallTruck(30, route, acceleration, carTotalIndex);
        if (multi >= 950) car = new Taxi(50, route, acceleration, carTotalIndex, setSpeedMultiplier());
        else car = new Car(50, route, acceleration,carTotalIndex, setSpeedMultiplier());
        countArrivals(route);
        if (checkSpaceForSpawn(car)){
            cars.add(car);
            carTotalIndex++;
        }
    }

    private void countArrivals(List<JunctionNode> route) {
        for (int i = 1; i < route.size(); i++) {
            route.get(i).countArrival(route.get(i - 1));
        }
    }

    private JunctionNode findLast(List<JunctionNode> closed, List<JunctionNode> next){
        for (int i = next.size() - 1; i >= 0; i--) {
            JunctionNode node = next.get(i);
            if (!closed.contains(node)) {
                return node;
            }
        }
        return null;
    }

    private void handleRoadClosing(RoadCloseEvent event){
        entryNodes.removeAll(event.getClosedNodes());
        List<JunctionNode> closed = new ArrayList<>(event.getClosedNodes());
        List<JunctionNode> allClosed = new ArrayList<>(event.getClosedNodes());
        List<JunctionNode> intersections = new ArrayList<>();
        Iterator<JunctionNode> iterator = closed.iterator();

        while (iterator.hasNext()) {
            JunctionNode node = iterator.next();

            if (node.getOutgoingNodes().size() > 2 ||
                    node.getIngoingNodes().size() > 2) {
                intersections.add(node);
                iterator.remove();
            }
        }
        pathCalculator.removeNodes(closed, intersections);
        List<Car> toRemove = new ArrayList<>();
        for(Car car: cars){
            ArrayList<JunctionNode> passed = car.getPreviousPath();
            ArrayList<JunctionNode> next = car.getFurtherPath();
            if (car.getFurtherPath().stream().anyMatch(allClosed::contains)){
                if (allClosed.contains(next.getFirst()) && allClosed.contains(passed.getLast())){
                    toRemove.add(car);
                } else {
                    boolean pathFound = false;
                    ArrayList<JunctionNode> route = new ArrayList<>(passed);
                    ArrayList<JunctionNode> nextRoute;
                    JunctionNode end;
                    while (!next.isEmpty()) {
                        if (closed.contains(next.getLast())){
                            end = findLast(closed, next);
                        } else {
                            end = next.getLast();
                        }

                        if (end == null) {
                            break;
                        }

                        if (end == next.getFirst()){
                            route.addAll(next);
                            pathFound = true;
                            break;
                        }
                        nextRoute = pathCalculator.CalculatePath(next.getFirst(), end);
                        if (!nextRoute.isEmpty()){
                            route.addAll(nextRoute);
                            pathFound = true;
                            break;
                        }
                        next.removeLast();

                    }
                    if (pathFound) {
                        car.setPath(route);
                    } else {
                        toRemove.add(car);
                    }
                }
            }
        }
        cars.removeAll(toRemove);
        nodes = nodes.stream()
                .filter(element -> !closed.contains(element))
                .toList();
    }


    private void playEvent(Event event) {
        switch (event) {
            case RoadCloseEvent roadCloseEvent -> {
                handleRoadClosing(roadCloseEvent);
            }
            default -> {}
        }
    }

    public int getThroughputTime() {
        return throughputTime;
    }

    public int getPassesSum() {
        return passesMap.values().stream().mapToInt(Integer::intValue).sum();
    }

    public int getCarTotalIndex() {
        return carTotalIndex;
    }

    public int getThroughputSum() {
        return throughputMap.values().stream().flatMap(map -> map.values().stream()).mapToInt(Integer::intValue).sum();
    }
}
