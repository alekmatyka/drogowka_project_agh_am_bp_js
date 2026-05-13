package DataModel;

import org.locationtech.jts.geom.Coordinate;

import java.util.*;

public class StreetModel {

    private Set<JunctionNode> nodes = new HashSet<>();

    private Map<Coordinate, JunctionNode> junctionNodeMap = new HashMap<>();

    public StreetModel() {
    }

    public void addNode(JunctionNode node) {
        nodes.add(node);
    }

    public JunctionNode getOrCreateNode(Coordinate coordinate) {
        if (junctionNodeMap.containsKey(coordinate)) return junctionNodeMap.get(coordinate);
        else {
            JunctionNode node = new JunctionNode(coordinate);
            junctionNodeMap.put(coordinate,node);
            return node;
        }
    }

    public int getNodeCount(){
        return junctionNodeMap.size();
    }

    public List<JunctionNode> getNodes() {
        return junctionNodeMap.values().stream().toList();
    }

    public boolean doesNodeExistsAtCoordinate(Coordinate coord){
        return junctionNodeMap.containsKey(coord);
    }
}
