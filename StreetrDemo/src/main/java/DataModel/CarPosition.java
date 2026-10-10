package DataModel;

import java.time.Instant;
import java.util.UUID;

public class CarPosition {
    private UUID simulationId;
    private int carId;
    private Instant time;
    private double x;
    private double y;
    private double speed;

    private double length;

    public UUID getSimulationId() {
        return simulationId;
    }

    public void setSimulationId(UUID simulationId) {
        this.simulationId = simulationId;
    }

    public Instant getTime() {
        return time;
    }

    public void setTime(Instant time) {
        this.time = time;
    }

    public CarPosition(UUID simulationId, int carId, Instant time, double x,  double y, double speed ) {
        this.simulationId = simulationId;
        this.speed = speed;
        this.y = y;
        this.x = x;
        this.time = time;
        this.carId = carId;
        this.length = 5.5;
    }

    public CarPosition(UUID simulationId, int carId, Instant time, double x,  double y, double speed, double length ) {
        this.simulationId = simulationId;
        this.speed = speed;
        this.y = y;
        this.x = x;
        this.time = time;
        this.carId = carId;
        this.length = length;
    }

    public int getCarId() {
        return carId;
    }

    public void setCarId(int carId) {
        this.carId = carId;
    }

    public double getX() {
        return x;
    }

    public void setX(double x) {
        this.x = x;
    }

    public double getSpeed() {
        return speed;
    }

    public void setSpeed(double speed) {
        this.speed = speed;
    }

    public double getY() {
        return y;
    }

    public void setY(double y) {
        this.y = y;
    }

    public double getLength() {
        return length;
    }
}