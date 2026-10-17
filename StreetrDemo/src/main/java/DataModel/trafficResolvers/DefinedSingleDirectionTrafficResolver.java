package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class DefinedSingleDirectionTrafficResolver implements TrafficResolver{

    private Map<Integer, JunctionNode> directions = new HashMap<>();

    private JunctionNode node;

    private boolean isGroup = false;

    private List<DefinedDirectionPhaseData> phases = new ArrayList<>();

    private int phase = 0;

    private int phaseTime;

    @Override
    public boolean canCarPass(Car car) {
        return !phases.get(phase).pass().isEmpty();
    }

    @Override
    public void update() {
        phaseTime++;
        if(phaseTime>phases.get(phase).duration()){
            phaseTime = 0;
            phase = (phase+1)% phases.size();
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        if(phases.get(phase).pass().isEmpty()){
            return List.of();
        } else {
            return directions.values().stream().map(JunctionNode::getCoordinate).toList();
        }
    }

    @Override
    public TrafficResolverType getType() {
        return null;
    }
}
