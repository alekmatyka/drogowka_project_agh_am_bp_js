package DataModel.trafficResolvers;

import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.List;

public interface TrafficResolver {

    boolean canCarPass(Car car);

    void update();

    List<Coordinate> getGreenDirections();

    TrafficResolverType getType();
}
