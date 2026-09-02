package SimulationBackend.cars;

import DataModel.JunctionNode;
import SimulationBackend.Car;

import java.util.ArrayList;

public class Truck extends Car {

    public Truck(double speedKmH, ArrayList<JunctionNode> path, int accelerationRate, int id) {
        super(speedKmH, path, (int) (accelerationRate * 0.75), id, 1);
        this.length = 20;
        this.safeDistance = 10;
    }
}
