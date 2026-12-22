package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.List;
import java.util.Map;

public interface TrafficResolver {

    boolean canCarPass(Car car);

    void update();

    List<Coordinate> getGreenDirections();

    TrafficResolverType getType();

    public default Map<Integer, JunctionNode> getDirections(){
        return Map.of();
    }
    public default int getPassGrantedAndZeroThem() {
        return 0;
    }

    public default List<JunctionNode> getCurrentPass(){
        return List.of();
    }

    public default void grantPass(){
        return;
    }

}
