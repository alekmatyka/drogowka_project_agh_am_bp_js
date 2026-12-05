package DataModel.trafficResolvers;

import DataModel.JunctionNode;
import DataModel.LightPhase;
import SimulationBackend.Car;
import org.locationtech.jts.geom.Coordinate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class DefinedSingleDirectionTrafficResolver implements LightsTrafficResolver {

    private Map<Integer, JunctionNode> directions = new HashMap<>();

    private JunctionNode node;

    private boolean isGroup = false;

    private List<DefinedDirectionPhaseData> phases = new ArrayList<>();

    private int phase = 0;

    private int phaseTime = 0;

    private int passGranted = 0;

    public DefinedSingleDirectionTrafficResolver(JunctionNode node) {
        this.node = node;
    }

    @Override
    public boolean canCarPass(Car car) {
        boolean pass = !phases.get(phase).pass().isEmpty();
        return pass;
    }

    @Override
    public List<JunctionNode> getCurrentPass() {
        List<JunctionNode> passNodes = new ArrayList<>();
        for(Integer dir: phases.get(phase).pass()){
            if(dir == 0){
                return directions.values().stream().toList();
            }

            passNodes.add(directions.get(dir));
        }
        return passNodes;
    }

    @Override
    public void update() {
        try {
            phaseTime++;
            if (phaseTime > phases.get(phase).duration()) {
                phaseTime = 0;
                phase = (phase + 1) % phases.size();
            }
        } catch (IndexOutOfBoundsException e) {
            System.out.println("ERROR: error while updating traffic light");
            System.out.println("Phases: " + this.phases);

            throw e;
        }
    }

    @Override
    public List<Coordinate> getGreenDirections() {
        if (phases.get(phase).pass().isEmpty()) {
            return List.of();
        } else {
            return directions.values().stream().map(JunctionNode::getCoordinate).toList();
        }
    }

    @Override
    public TrafficResolverType getType() {
        return TrafficResolverType.LIGHTS_SINGLE;
    }

    @Override
    public void clearPhases() {
        this.phases.clear();
    }

    @Override
    public void addPhase(LightPhase phase) {

    }

    @Override
    public void addPhase(DefinedDirectionPhaseData phase) {
        this.phases.add(phase);
    }

    @Override
    public boolean isGroup() {
        return this.isGroup;
    }

    @Override
    public void setGroup(boolean group) {
        this.isGroup = group;
    }

    @Override
    public void addDirection(int dirNumber, JunctionNode direction) {
        directions.put(dirNumber, direction);


    }

    @Override
    public JunctionNode getNode() {
        return this.node;
    }

    @Override
    public List<DefinedDirectionPhaseData> getPhases() {
        return phases;
    }

    @Override
    public Map<Integer, JunctionNode> getDirections(){
        return directions;
    }

    @Override
    public int getPassGrantedAndZeroThem() {
        int passes = passGranted;
        passGranted = 0;
        return passes;
    }

    @Override
    public void grantPass(){
        passGranted++;
    }

}
