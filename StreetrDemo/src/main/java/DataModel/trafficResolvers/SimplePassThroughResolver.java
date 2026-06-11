package DataModel.trafficResolvers;

import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.List;

public class SimplePassThroughResolver implements TrafficResolver{
    @Override
    public boolean canCarPass(Car car) {
        return true;
    }
    //zwykle łączenie dwóch odcinków drogi

    @Override
    public void update() {
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        return List.of();
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.PASS_THROUGH;
    }
}
