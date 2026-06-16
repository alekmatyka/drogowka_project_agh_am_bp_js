package DataModel;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public class TrafficLightState {

    private UUID simulationId;
    private Instant time;
    private double x;
    private double y;

    private List<Double> greenDirectionX;

    private List<Double> greenDirectionY;

    public UUID getSimulationId() {
        return simulationId;
    }

    public Instant getTime() {
        return time;
    }

    public double getX() {
        return x;
    }

    public double getY() {
        return y;
    }

    public List<Double> getGreenDirectionX() {
        return greenDirectionX;
    }

    public List<Double> getGreenDirectionY() {
        return greenDirectionY;
    }

    public TrafficLightState(UUID simulationId, Instant time, double x, double y, List<Double> greenDirectionX, List<Double> greenDirectionY) {
        this.simulationId = simulationId;
        this.time = time;
        this.x = x;
        this.y = y;
        this.greenDirectionX = greenDirectionX;
        this.greenDirectionY = greenDirectionY;
    }
}
