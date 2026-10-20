package SimulationBackend.cars;

import DataModel.JunctionNode;
import SimulationBackend.Car;

import java.util.ArrayList;

public class SmallTruck extends Car {

    public SmallTruck(double speedKmH, ArrayList<JunctionNode> path, int accelerationRate, int id) {
        super(speedKmH, path, (int) (accelerationRate * 0.75), id, 1);
        this.length = 5.5;
    }
}
