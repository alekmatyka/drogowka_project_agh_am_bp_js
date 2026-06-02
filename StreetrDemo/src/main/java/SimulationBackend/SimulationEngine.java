package SimulationBackend;

import DataModel.CarPosition;
import DataModel.JunctionNode;
import DataModel.TrafficLightState;
import org.geotools.api.referencing.FactoryException;
import org.geotools.api.referencing.crs.CoordinateReferenceSystem;
import org.geotools.api.referencing.operation.MathTransform;
import org.geotools.api.referencing.operation.TransformException;
import org.geotools.geometry.jts.JTS;
import org.geotools.referencing.CRS;
import org.locationtech.jts.geom.Coordinate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;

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
    private final Random random = new Random();

    public SimulationEngine(UUID uuid,List<JunctionNode> nodes, double rate, int initialCars, double simulationTick) throws FactoryException {
        this.nodes = nodes;
        this.spawnRate = rate;
        this.deltaTime = simulationTick;
        this.entryNodes = EntryNodes(nodes);
        this.pathCalculator = new PathCalculation(nodes, 0.5);
        this.cars = spawnInitials(initialCars, nodes, this.pathCalculator);
        this.uuid = uuid;


        CoordinateReferenceSystem targetCRS  = CRS.decode("EPSG:4326",true);
        CoordinateReferenceSystem sourceCRS  = CRS.decode("EPSG:2178",true);
        transform = CRS.findMathTransform(sourceCRS, targetCRS);
    }

    private List<JunctionNode> EntryNodes(List<JunctionNode> nodes){
        ArrayList<JunctionNode> entries = new ArrayList<>();
        for (JunctionNode node : nodes) {
            if (node.getOutgoingNodes().size() == 1) {
                entries.add(node);
            }
        }
        return entries;
    }

    private double setSpeedMultiplier(){
        int multi = this.random.nextInt(100);
        if (multi <= 1) return 1.2;
        else if (multi <= 10) return 0.9;
        else if (multi >= 98) return 1.5;
        else return 1.0;
    }

    private ArrayList<Car> spawnInitials(int number, List<JunctionNode> nodes, PathCalculation pathCalculator) {
        ArrayList<Car> initialCars = new ArrayList<>();
        if (nodes.isEmpty()) return initialCars;
        while (initialCars.size()<number) {
            JunctionNode start = nodes.get(this.random.nextInt(nodes.size()));
            JunctionNode end = nodes.get(this.random.nextInt(nodes.size()));
            if (start.equals(end)) {
//                i--;
                continue;
            }
            ArrayList<JunctionNode> route = pathCalculator.CalculatePath(start, end);
            if (route.size() > 1) {
                int acc = this.random.nextInt(5) + 1; //przyśpieszenie
                initialCars.add(new Car(50, route, acc,carTotalIndex, setSpeedMultiplier()));
                carTotalIndex++;
            } else {
//                i--;
            }
        }
        return initialCars;
    }

    public void updateSimulation() {
        //TODO Aktualizacja stanu świateł
        spawnAccumulator += this.deltaTime;
        if (spawnAccumulator >= spawnRate) {
            spawnNewVehicle();
            spawnAccumulator %= spawnRate;
        }

        for(JunctionNode node: nodes){
            if(node.hasLights()) node.updateTrafficResolver();
        }

        for (int i = cars.size() - 1; i >= 0; i--) {
            Car car = cars.get(i);
            car.move(this.deltaTime, this.cars);

            if (car.hasFinished()) {
                cars.remove(i);
            }
        }
    }


    private void spawnNewVehicle() {
        if (entryNodes.isEmpty() || nodes.isEmpty()) return;
        JunctionNode start = entryNodes.get(this.random.nextInt(entryNodes.size()));
        JunctionNode end = entryNodes.get(this.random.nextInt(entryNodes.size()));

        if (start.equals(end)) return;
        ArrayList<JunctionNode> route = pathCalculator.CalculatePath(start, end);

        if (route.size() > 1) {
            int randomAcc = random.nextInt(5) + 1;
            cars.add(new Car(50, route, randomAcc,carTotalIndex, setSpeedMultiplier()));
            carTotalIndex++;
        }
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
                    car.getSpeed()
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
}
